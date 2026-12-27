import React from 'react';
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  History,
  Info,
  Trash2,
  Users,
  X,
  AlertTriangle,
  Clock,
  Lock
} from 'lucide-react';
import {
  ConsultantPersonnel,
  HistoricalSupervisionConsultant,
  SupervisionConsultantInfo,
  formatAccounting
} from '../types';
import { getRegisteredConsultantFirms } from './ConsultantPdfExport';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
}

export interface NewConsultantFormState {
  firmName: string;
  associationType: string;
  jvPartners: string;
  contractRefNo: string;
  contractSignDate: string;
  commencementDate: string;
  originalCompletionDate: string;
  revisedCompletionDate: string;
  originalFeeEtb: number;
  revisedFeeEtb: number;
  enableUsdPayments: boolean;
  originalFeeUsd: number;
  revisedFeeUsd: number;
  contractType: string;
  residentEngineerName: string;
  residentEngineerPhone: string;
  residentEngineerEmail: string;
  headOfficeAddress: string;
  headOfficePhone: string;
  headOfficeEmail: string;
  headOfficeContactPerson: string;
  siteOfficeLocation: string;
  scopeOfServices: string;
  handoverDate: string;
  transitionReason: string;
  transitionNotes: string;
  retainPersonnelMode: 'all' | 'key_only' | 'none';
}

export interface ReplacePersonnelFormState {
  replacementDate: string;
  reason: string;
  successorName: string;
  successorPosition: string;
  successorCategory: string;
  successorQualification: string;
  successorExperience: number;
  successorAllocatedMM: number;
  successorInputMM: number;
  successorPhone: string;
  successorEmail: string;
  successorSiteStation: string;
  successorRemarks: string;
}

const INPUT_CLS =
  'w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';
const LABEL_CLS = 'block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1';

export function ConsultantConfirmModal({
  dialog,
  onClose
}: {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}) {
  if (!dialog) return null;
  const isDanger = dialog.tone !== 'primary';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 shadow-xl space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isDanger
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{dialog.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-line leading-relaxed">
              {dialog.message}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              dialog.onConfirm();
              onClose();
            }}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
              isDanger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EditConsultantModal({
  isOpen,
  onClose,
  consultantForm,
  setConsultantForm,
  editModalSection,
  setEditModalSection,
  totalContractPriceE,
  formError,
  onSave,
  isContractLocked = false
}: {
  isOpen: boolean;
  onClose: () => void;
  consultantForm: SupervisionConsultantInfo;
  setConsultantForm: React.Dispatch<React.SetStateAction<SupervisionConsultantInfo>>;
  editModalSection: 'all' | 'firm' | 'financial' | 'dates' | 'headOffice' | 'residentEngineer' | 'scope';
  setEditModalSection: (sec: 'all' | 'firm' | 'financial' | 'dates' | 'headOffice' | 'residentEngineer' | 'scope') => void;
  totalContractPriceE: { etb: number; usd: number; combinedEtb?: number };
  formError: string | null;
  onSave: () => void;
  isContractLocked?: boolean;
}) {
  if (!isOpen) return null;
  const consultantFirms = getRegisteredConsultantFirms();
  const sections: { id: typeof editModalSection; label: string }[] = [
    { id: 'all', label: 'All Sections' },
    { id: 'firm', label: 'Firm & Association' },
    { id: 'financial', label: 'Remuneration' },
    { id: 'dates', label: 'Timeline' },
    { id: 'headOffice', label: 'Head Office' },
    { id: 'residentEngineer', label: 'Resident Engineer' },
    { id: 'scope', label: 'Scope' }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-hidden">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Edit Supervision Consultant Contract
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {consultantForm.contractRefNo || 'Contract Profile'} — update entity details, fees, milestones, and representatives.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg">
            {sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setEditModalSection(sec.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  editModalSection === sec.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 divide-y divide-slate-200 dark:divide-slate-800">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'firm') && (
            <div className="space-y-3.5 pt-1 first:pt-0">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                1. Consulting Entity & Association
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Auto-Fill from Registered Consultant Firms Directory</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const selected = consultantFirms.find((f) => f.id === val || f.firmName === val);
                      if (selected) {
                        setConsultantForm((prev) => ({
                          ...prev,
                          firmName: selected.firmName,
                          tinNumber: selected.tinNumber || prev.tinNumber,
                          countryOfOrigin: selected.countryOfOrigin || prev.countryOfOrigin || 'Ethiopia',
                          constructionLicenseNo: selected.constructionLicenseNo || prev.constructionLicenseNo,
                          headOfficeAddress: selected.address || prev.headOfficeAddress,
                          headOfficePhone: selected.phone || prev.headOfficePhone,
                          headOfficeEmail: selected.email || prev.headOfficeEmail,
                          headOfficeContactPerson: selected.contactPerson || prev.headOfficeContactPerson
                        }));
                      }
                    }}
                    className={INPUT_CLS}
                  >
                    <option value="">-- Select Registered Consultant Firm --</option>
                    {consultantFirms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.firmName} (TIN: {f.tinNumber} - {f.countryOfOrigin})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>
                    {consultantForm.associationType === 'Sole Consultant'
                      ? 'Consulting Firm Name *'
                      : 'Consulting Firm / Lead Partner Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={consultantForm.firmName}
                    onChange={(e) => setConsultantForm({ ...consultantForm, firmName: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>TIN Number</label>
                  <input
                    type="text"
                    value={consultantForm.tinNumber || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, tinNumber: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>Country of Origin</label>
                  <input
                    type="text"
                    value={consultantForm.countryOfOrigin || 'Ethiopia'}
                    onChange={(e) => setConsultantForm({ ...consultantForm, countryOfOrigin: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>License No</label>
                  <input
                    type="text"
                    value={consultantForm.constructionLicenseNo || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, constructionLicenseNo: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>Association Type</label>
                  <select
                    value={consultantForm.associationType || 'Joint Venture (JV)'}
                    onChange={(e) => {
                      const newType = e.target.value as SupervisionConsultantInfo['associationType'];
                      setConsultantForm({
                        ...consultantForm,
                        associationType: newType,
                        jvPartners: newType === 'Sole Consultant' ? '' : consultantForm.jvPartners
                      });
                    }}
                    className={INPUT_CLS}
                  >
                    <option value="Sole Consultant">Sole Consultant</option>
                    <option value="Joint Venture (JV)">Joint Venture (JV)</option>
                    <option value="Lead Consultant">Lead Consultant</option>
                    <option value="Association / Consortium">Association / Consortium</option>
                  </select>
                </div>

                <div>
                  <label className={LABEL_CLS}>Contract Agreement Reference No</label>
                  <input
                    type="text"
                    value={consultantForm.contractRefNo || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, contractRefNo: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>

                <div>
                  <label className={LABEL_CLS}>Contract Remuneration Model</label>
                  <select
                    value={consultantForm.contractType || 'Time-Based'}
                    onChange={(e) =>
                      setConsultantForm({
                        ...consultantForm,
                        contractType: e.target.value as SupervisionConsultantInfo['contractType']
                      })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="Time-Based">Time-Based (Man-Months & Reimbursables)</option>
                    <option value="Lump-Sum">Lump-Sum Fixed Fee</option>
                    <option value="Percentage of Works">Percentage of Civil Works</option>
                    <option value="Hybrid">Hybrid (Time-Based + Milestone Fees)</option>
                  </select>
                </div>

                {consultantForm.associationType !== 'Sole Consultant' && (
                  <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className={LABEL_CLS}>Lead Firm (from Registry)</label>
                      <select
                        value={consultantForm.leadFirmName || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const lead = consultantFirms.find((f) => f.firmName === val || f.id === val);
                          if (lead) {
                            const partnerName = consultantForm.partnerFirmName || '';
                            const combinedName = partnerName ? `${lead.firmName} in JV with ${partnerName}` : lead.firmName;
                            const jvDetails = partnerName
                              ? `Lead Partner: ${lead.firmName} (${lead.countryOfOrigin || 'Ethiopia'}, TIN: ${lead.tinNumber || 'N/A'}) & Associate Partner: ${partnerName}`
                              : `Lead Partner: ${lead.firmName} (${lead.countryOfOrigin || 'Ethiopia'}, TIN: ${lead.tinNumber || 'N/A'})`;
                            setConsultantForm((prev) => ({
                              ...prev,
                              leadFirmName: lead.firmName,
                              firmName: combinedName,
                              tinNumber: lead.tinNumber || prev.tinNumber,
                              countryOfOrigin: lead.countryOfOrigin || prev.countryOfOrigin,
                              constructionLicenseNo: lead.constructionLicenseNo || prev.constructionLicenseNo,
                              jvPartners: jvDetails
                            }));
                          } else {
                            setConsultantForm((prev) => ({ ...prev, leadFirmName: val }));
                          }
                        }}
                        className={INPUT_CLS}
                      >
                        <option value="">-- Choose Lead Firm --</option>
                        {consultantFirms.map((f) => (
                          <option key={f.id} value={f.firmName}>
                            {f.firmName} ({f.countryOfOrigin || 'Ethiopia'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className={LABEL_CLS}>Associate / JV Partner Firm</label>
                      <select
                        value={consultantForm.partnerFirmName || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const partner = consultantFirms.find((f) => f.firmName === val || f.id === val);
                          if (partner) {
                            const leadName = consultantForm.leadFirmName || consultantForm.firmName.split(' in JV')[0] || '';
                            const combinedName = leadName ? `${leadName} in JV with ${partner.firmName}` : partner.firmName;
                            const jvDetails = leadName
                              ? `Lead Partner: ${leadName} & Associate Partner: ${partner.firmName} (${partner.countryOfOrigin || 'Ethiopia'}, TIN: ${partner.tinNumber || 'N/A'})`
                              : `Associate Partner: ${partner.firmName} (${partner.countryOfOrigin || 'Ethiopia'}, TIN: ${partner.tinNumber || 'N/A'})`;
                            setConsultantForm((prev) => ({
                              ...prev,
                              partnerFirmName: partner.firmName,
                              firmName: combinedName,
                              jvPartners: jvDetails
                            }));
                          } else {
                            setConsultantForm((prev) => ({ ...prev, partnerFirmName: val }));
                          }
                        }}
                        className={INPUT_CLS}
                      >
                        <option value="">-- Choose JV Partner --</option>
                        {consultantFirms
                          .filter((f) => f.firmName !== consultantForm.leadFirmName)
                          .map((f) => (
                            <option key={f.id} value={f.firmName}>
                              {f.firmName} ({f.countryOfOrigin || 'Ethiopia'})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className={LABEL_CLS}>Lead Firm Share (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={consultantForm.leadSharePct ?? 60}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(99, Number(e.target.value) || 60));
                          setConsultantForm((prev) => ({ ...prev, leadSharePct: val, partnerSharePct: 100 - val }));
                        }}
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>

                    <div>
                      <label className={LABEL_CLS}>Associate Partner Share (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={consultantForm.partnerSharePct ?? 40}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(99, Number(e.target.value) || 40));
                          setConsultantForm((prev) => ({ ...prev, partnerSharePct: val, leadSharePct: 100 - val }));
                        }}
                        className={`${INPUT_CLS} font-mono`}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'financial') && (
            <div className="space-y-3.5 pt-5 first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  2. Contract Financial Remuneration & Fees
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  {totalContractPriceE.etb > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConsultantForm((prev) => ({
                          ...prev,
                          originalFeeEtb: totalContractPriceE.etb,
                          revisedFeeEtb: totalContractPriceE.etb,
                          originalFeeUsd: totalContractPriceE.usd > 0 ? totalContractPriceE.usd : prev.originalFeeUsd,
                          revisedFeeUsd: totalContractPriceE.usd > 0 ? totalContractPriceE.usd : prev.revisedFeeUsd
                        }))
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg cursor-pointer"
                    >
                      Sync Total Price E ({formatAccounting(totalContractPriceE.combinedEtb ?? totalContractPriceE.etb, 'ETB')})
                    </button>
                  )}
                  <label
                    className={`inline-flex items-center gap-2 text-xs font-medium ${
                      isContractLocked
                        ? 'cursor-not-allowed text-slate-400 dark:text-slate-500'
                        : 'cursor-pointer text-slate-700 dark:text-slate-300'
                    }`}
                    title={isContractLocked ? 'Locked with contract amount' : undefined}
                  >
                    <input
                      type="checkbox"
                      disabled={isContractLocked}
                      checked={!!consultantForm.enableUsdPayments}
                      onChange={(e) => {
                        if (isContractLocked) return;
                        setConsultantForm({ ...consultantForm, enableUsdPayments: e.target.checked });
                      }}
                      className="w-4 h-4 rounded disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <span>Enable USD Remuneration</span>
                    {isContractLocked && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Locked</span>
                      </span>
                    )}
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Original Contract Fee (ETB) *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={consultantForm.originalFeeEtb || 0}
                    onChange={(e) => setConsultantForm({ ...consultantForm, originalFeeEtb: parseFloat(e.target.value) || 0 })}
                    className={`${INPUT_CLS} font-mono font-semibold`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Revised / Approved Contract Fee (ETB) *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={consultantForm.revisedFeeEtb || 0}
                    onChange={(e) => setConsultantForm({ ...consultantForm, revisedFeeEtb: parseFloat(e.target.value) || 0 })}
                    className={`${INPUT_CLS} font-mono font-semibold`}
                  />
                </div>

                {consultantForm.enableUsdPayments && (
                  <>
                    <div>
                      <label className={LABEL_CLS}>Original Foreign Fee (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={isContractLocked}
                        value={consultantForm.originalFeeUsd || 0}
                        onChange={(e) =>
                          setConsultantForm({ ...consultantForm, originalFeeUsd: parseFloat(e.target.value) || 0 })
                        }
                        className={`${INPUT_CLS} font-mono ${isContractLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Revised Foreign Fee (USD)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        disabled={isContractLocked}
                        value={consultantForm.revisedFeeUsd || 0}
                        onChange={(e) =>
                          setConsultantForm({ ...consultantForm, revisedFeeUsd: parseFloat(e.target.value) || 0 })
                        }
                        className={`${INPUT_CLS} font-mono ${isContractLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Performance Evaluation Rating</label>
                  <select
                    value={consultantForm.performanceRating || 'Satisfactory'}
                    onChange={(e) =>
                      setConsultantForm({
                        ...consultantForm,
                        performanceRating: e.target.value as SupervisionConsultantInfo['performanceRating']
                      })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="Outstanding">Outstanding (Exceeding FIDIC & Client Milestones)</option>
                    <option value="Satisfactory">Satisfactory (Meeting All Quality & Schedule Deliverables)</option>
                    <option value="Needs Improvement">Needs Improvement (Delayed Reviews or Staffing Gaps)</option>
                    <option value="Critical">Critical (Significant Non-Compliance / Formal Warning)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'dates') && (
            <div className="space-y-3.5 pt-5 first:pt-0">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                3. Contractual Dates & Milestones
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Contract Signing Date</label>
                  <input
                    type="date"
                    value={consultantForm.contractSignDate || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, contractSignDate: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Supervision Commencement Date *</label>
                  <input
                    type="date"
                    required
                    value={consultantForm.commencementDate || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, commencementDate: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Original Completion Date *</label>
                  <input
                    type="date"
                    required
                    value={consultantForm.originalCompletionDate || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, originalCompletionDate: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Revised / Approved Completion Date (EOT)</label>
                  <input
                    type="date"
                    value={consultantForm.revisedCompletionDate || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, revisedCompletionDate: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              </div>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'headOffice') && (
            <div className="space-y-3.5 pt-5 first:pt-0">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                4. Head Office & Corporate Liaison
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Physical Address</label>
                  <input
                    type="text"
                    value={consultantForm.headOfficeAddress || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, headOfficeAddress: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Authorized Representative</label>
                  <input
                    type="text"
                    value={consultantForm.headOfficeContactPerson || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, headOfficeContactPerson: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Corporate Phone</label>
                  <input
                    type="text"
                    value={consultantForm.headOfficePhone || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, headOfficePhone: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Corporate Email</label>
                  <input
                    type="email"
                    value={consultantForm.headOfficeEmail || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, headOfficeEmail: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'residentEngineer') && (
            <div className="space-y-3.5 pt-5 first:pt-0">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                5. Resident Engineer & Site Office
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Resident Engineer Full Name</label>
                  <input
                    type="text"
                    value={consultantForm.residentEngineerName || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, residentEngineerName: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Site Camp / Base Office Location</label>
                  <input
                    type="text"
                    value={consultantForm.siteOfficeLocation || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, siteOfficeLocation: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Direct Phone</label>
                  <input
                    type="text"
                    value={consultantForm.residentEngineerPhone || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, residentEngineerPhone: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Official Email</label>
                  <input
                    type="email"
                    value={consultantForm.residentEngineerEmail || ''}
                    onChange={(e) => setConsultantForm({ ...consultantForm, residentEngineerEmail: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            </div>
          )}

          {(editModalSection === 'all' || editModalSection === 'scope') && (
            <div className="space-y-3 pt-5 first:pt-0">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                6. Scope of Consultancy Services
              </h4>
              <textarea
                rows={4}
                value={consultantForm.scopeOfServices || ''}
                onChange={(e) => setConsultantForm({ ...consultantForm, scopeOfServices: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Fee:{' '}
            <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
              {formatAccounting(consultantForm.revisedFeeEtb || consultantForm.originalFeeEtb || 0, 'ETB')}
            </strong>
            {consultantForm.enableUsdPayments && (
              <span className="ml-2 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                + {formatAccounting(consultantForm.revisedFeeUsd || consultantForm.originalFeeUsd || 0, 'USD')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSave}
              className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Save Contract Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PersonnelFormModal({
  isOpen,
  onClose,
  selectedPersonnel,
  personnelForm,
  setPersonnelForm,
  formError,
  onSave
}: {
  isOpen: boolean;
  onClose: () => void;
  selectedPersonnel: ConsultantPersonnel | null;
  personnelForm: Partial<ConsultantPersonnel>;
  setPersonnelForm: React.Dispatch<React.SetStateAction<Partial<ConsultantPersonnel>>>;
  formError: string | null;
  onSave: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-xl shadow-2xl my-8 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            {selectedPersonnel ? 'Edit Assigned Personnel' : 'Assign New Consultant Personnel'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Title *</label>
              <select
                value={personnelForm.gender || 'Mr.'}
                onChange={(e) => setPersonnelForm({ ...personnelForm, gender: e.target.value as 'Mr.' | 'Miss' })}
                className={INPUT_CLS}
              >
                <option value="Mr.">Mr.</option>
                <option value="Miss">Miss</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>First Name *</label>
              <input
                type="text"
                placeholder="e.g. Yohannes"
                value={personnelForm.firstName || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, firstName: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Father Name *</label>
              <input
                type="text"
                placeholder="e.g. Tadesse"
                value={personnelForm.fatherName || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, fatherName: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Grand Father Name *</label>
              <input
                type="text"
                placeholder="e.g. Bekele"
                value={personnelForm.grandfatherName || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, grandfatherName: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div className="sm:col-span-3 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-mono">
              Full Name:{' '}
              <strong>
                {`${personnelForm.gender || 'Mr.'} ${personnelForm.firstName || '[Name]'} ${personnelForm.fatherName || '[Father]'} ${personnelForm.grandfatherName || '[Grand Father]'}`}
              </strong>
            </div>

            <div className="sm:col-span-3">
              <label className={LABEL_CLS}>Specific Position / Key Role *</label>
              <input
                type="text"
                placeholder="e.g. Senior Highway / Pavement Engineer"
                value={personnelForm.position || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, position: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Staff Category</label>
              <select
                value={personnelForm.category || 'Key Personnel'}
                onChange={(e) =>
                  setPersonnelForm({
                    ...personnelForm,
                    category: e.target.value as ConsultantPersonnel['category']
                  })
                }
                className={INPUT_CLS}
              >
                <option value="Key Personnel">Key Personnel</option>
                <option value="Non-Key Professional">Non-Key Professional</option>
                <option value="Sub-Professional">Sub-Professional</option>
                <option value="Technical Support">Technical Support</option>
                <option value="Administrative Support">Administrative Support</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Assignment Date *</label>
              <input
                type="date"
                value={personnelForm.assignmentDate || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, assignmentDate: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Deployment Status</label>
              <select
                value={personnelForm.status || 'Active'}
                onChange={(e) => {
                  const newStatus = e.target.value as ConsultantPersonnel['status'];
                  const todayStr = new Date().toISOString().split('T')[0];
                  let nextDemobDate = personnelForm.demobilizationDate;
                  if ((newStatus === 'Demobilized' || newStatus === 'Replaced') && !nextDemobDate) {
                    nextDemobDate = todayStr;
                  } else if (newStatus === 'Active' && nextDemobDate === todayStr) {
                    nextDemobDate = '';
                  }
                  setPersonnelForm({ ...personnelForm, status: newStatus, demobilizationDate: nextDemobDate });
                }}
                className={INPUT_CLS}
              >
                <option value="Active">Active</option>
                <option value="Demobilized">Demobilized</option>
                <option value="On Leave">On Leave</option>
                <option value="Replaced">Replaced</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Demobilization Date</label>
              <input
                type="date"
                value={personnelForm.demobilizationDate || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, demobilizationDate: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Qualifications</label>
              <input
                type="text"
                placeholder="e.g. MSc Highway Engineering"
                value={personnelForm.qualification || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, qualification: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Experience (Yrs)</label>
              <input
                type="number"
                value={personnelForm.yearsExperience || 0}
                onChange={(e) => setPersonnelForm({ ...personnelForm, yearsExperience: parseInt(e.target.value, 10) || 0 })}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Allocated Man-Months</label>
              <input
                type="number"
                step="0.5"
                value={personnelForm.manMonthsAllocated || 0}
                onChange={(e) =>
                  setPersonnelForm({ ...personnelForm, manMonthsAllocated: parseFloat(e.target.value) || 0 })
                }
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Expended Man-Months</label>
              <input
                type="number"
                step="0.5"
                value={personnelForm.manMonthsInput || 0}
                onChange={(e) => setPersonnelForm({ ...personnelForm, manMonthsInput: parseFloat(e.target.value) || 0 })}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Site Station</label>
              <input
                type="text"
                placeholder="e.g. Main Camp"
                value={personnelForm.siteStation || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, siteStation: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Phone</label>
              <input
                type="text"
                value={personnelForm.contactPhone || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, contactPhone: e.target.value })}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Email</label>
              <input
                type="email"
                value={personnelForm.contactEmail || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, contactEmail: e.target.value })}
                className={INPUT_CLS}
              />
            </div>

            <div className="sm:col-span-3">
              <label className={LABEL_CLS}>Remarks</label>
              <textarea
                rows={2}
                value={personnelForm.remarks || ''}
                onChange={(e) => setPersonnelForm({ ...personnelForm, remarks: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer"
          >
            {selectedPersonnel ? 'Save Personnel' : 'Confirm Assignment'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PersonnelDetailModal({
  person,
  onClose,
  getAssignmentDuration
}: {
  person: ConsultantPersonnel | null;
  onClose: () => void;
  getAssignmentDuration: (start: string, end?: string) => string;
}) {
  if (!person) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 w-full max-w-lg shadow-2xl space-y-4">
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{person.name}</h3>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">{person.position}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Assignment Date</dt>
            <dd className="font-mono font-semibold text-slate-900 dark:text-white">{person.assignmentDate || 'N/A'}</dd>
          </div>
          {person.demobilizationDate && (
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">
                {person.status === 'Replaced' ? 'Replacement Date' : 'Demobilization Date'}
              </dt>
              <dd className="font-mono font-semibold text-rose-600 dark:text-rose-400">{person.demobilizationDate}</dd>
            </div>
          )}
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Duration on Project</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              {getAssignmentDuration(person.assignmentDate, person.demobilizationDate)}
            </dd>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Category & Status</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              {person.category} · {person.status}
            </dd>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Man-Months</dt>
            <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {person.manMonthsInput || 0} expended / {person.manMonthsAllocated || 0} allocated
            </dd>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Qualifications</dt>
            <dd className="font-medium text-slate-900 dark:text-white text-right">
              {person.qualification || 'N/A'} ({person.yearsExperience || 0} yrs)
            </dd>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <dt className="text-slate-500">Site Station</dt>
            <dd className="font-medium text-slate-900 dark:text-white">{person.siteStation || 'Main Site Camp'}</dd>
          </div>
        </dl>

        {person.remarks && (
          <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 block mb-0.5">Remarks</span>
            {person.remarks}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function QuickHeadOfficeModal({
  isOpen,
  onClose,
  headOfficeForm,
  setHeadOfficeForm,
  onSave
}: {
  isOpen: boolean;
  onClose: () => void;
  headOfficeForm: {
    headOfficeAddress: string;
    headOfficePhone: string;
    headOfficeEmail: string;
    headOfficeContactPerson: string;
  };
  setHeadOfficeForm: React.Dispatch<
    React.SetStateAction<{
      headOfficeAddress: string;
      headOfficePhone: string;
      headOfficeEmail: string;
      headOfficeContactPerson: string;
    }>
  >;
  onSave: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 w-full max-w-lg shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            Edit Consultant Head Office
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className={LABEL_CLS}>Physical Address</label>
            <input
              type="text"
              value={headOfficeForm.headOfficeAddress}
              onChange={(e) => setHeadOfficeForm({ ...headOfficeForm, headOfficeAddress: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Authorized Representative</label>
            <input
              type="text"
              value={headOfficeForm.headOfficeContactPerson}
              onChange={(e) => setHeadOfficeForm({ ...headOfficeForm, headOfficeContactPerson: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Corporate Phone</label>
            <input
              type="text"
              value={headOfficeForm.headOfficePhone}
              onChange={(e) => setHeadOfficeForm({ ...headOfficeForm, headOfficePhone: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Corporate Email</label>
            <input
              type="email"
              value={headOfficeForm.headOfficeEmail}
              onChange={(e) => setHeadOfficeForm({ ...headOfficeForm, headOfficeEmail: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer"
          >
            Update Head Office
          </button>
        </div>
      </div>
    </div>
  );
}

export function AssignNewConsultantModal({
  isOpen,
  onClose,
  consultant,
  newConsultantForm,
  setNewConsultantForm,
  formError,
  onConfirm
}: {
  isOpen: boolean;
  onClose: () => void;
  consultant: SupervisionConsultantInfo;
  newConsultantForm: NewConsultantFormState;
  setNewConsultantForm: React.Dispatch<React.SetStateAction<NewConsultantFormState>>;
  formError: string | null;
  onConfirm: () => void;
}) {
  if (!isOpen) return null;
  const consultantFirms = getRegisteredConsultantFirms();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 w-full max-w-2xl shadow-2xl my-8 space-y-4">
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-amber-600" />
              Assign Successor Consultant (Continuation of Service)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Archives {consultant.firmName} and transitions supervision to a successor consultant.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {formError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto pr-1">
          <div>
            <label className={LABEL_CLS}>Transition Reason *</label>
            <select
              value={newConsultantForm.transitionReason}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, transitionReason: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="Completion of Assigned Service Duration (including approved extensions)">
                Time assigned completed (contract & extension expired)
              </option>
              <option value="Contract termination & re-tendering">Contract termination & re-tendering</option>
              <option value="Mutual agreement & administrative transition">
                Mutual agreement & administrative transition
              </option>
              {consultant.associationType !== 'Sole Consultant' && (
                <option value="Joint venture restructuring / substitution">Joint venture restructuring / substitution</option>
              )}
              <option value="Continuation of service under fresh engagement">
                Continuation of service under fresh engagement
              </option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLS}>Handover Date *</label>
            <input
              type="date"
              value={newConsultantForm.handoverDate}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, handoverDate: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={newConsultantForm.retainPersonnelMode === 'all'}
                onChange={(e) =>
                  setNewConsultantForm({ ...newConsultantForm, retainPersonnelMode: e.target.checked ? 'all' : 'none' })
                }
                className="w-4 h-4 rounded"
              />
              <span>Retain existing active site personnel roster for the new consultant</span>
            </label>
          </div>

          <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className={LABEL_CLS}>Select from Registered Consultant Directory</label>
            <select
              defaultValue=""
              onChange={(e) => {
                const selected = consultantFirms.find((f) => f.id === e.target.value || f.firmName === e.target.value);
                if (selected) {
                  setNewConsultantForm((prev) => ({ ...prev, firmName: selected.firmName }));
                }
              }}
              className={INPUT_CLS}
            >
              <option value="">-- Choose Registered Consultant Entity --</option>
              {consultantFirms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.firmName} (TIN: {f.tinNumber} - {f.countryOfOrigin})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>New Consulting Firm Name *</label>
            <input
              type="text"
              value={newConsultantForm.firmName}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, firmName: e.target.value })}
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>Association Type</label>
            <select
              value={newConsultantForm.associationType}
              onChange={(e) =>
                setNewConsultantForm({
                  ...newConsultantForm,
                  associationType: e.target.value,
                  jvPartners: e.target.value === 'Sole Consultant' ? '' : newConsultantForm.jvPartners
                })
              }
              className={INPUT_CLS}
            >
              <option value="Sole Consultant">Sole Consultant</option>
              <option value="Joint Venture (JV)">Joint Venture (JV)</option>
              <option value="Lead Consultant">Lead Consultant</option>
              <option value="Association / Consortium">Association / Consortium</option>
            </select>
          </div>

          <div>
            <label className={LABEL_CLS}>New Contract Reference No *</label>
            <input
              type="text"
              value={newConsultantForm.contractRefNo}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, contractRefNo: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>New Contract Fee (ETB)</label>
            <input
              type="number"
              value={newConsultantForm.originalFeeEtb}
              onChange={(e) => {
                const v = parseFloat(e.target.value) || 0;
                setNewConsultantForm({ ...newConsultantForm, originalFeeEtb: v, revisedFeeEtb: v });
              }}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={newConsultantForm.enableUsdPayments}
                onChange={(e) => setNewConsultantForm({ ...newConsultantForm, enableUsdPayments: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <span>Enable USD Remuneration</span>
            </label>
          </div>

          {newConsultantForm.enableUsdPayments && (
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>New Foreign Fee (USD)</label>
              <input
                type="number"
                value={newConsultantForm.originalFeeUsd}
                onChange={(e) => {
                  const v = parseFloat(e.target.value) || 0;
                  setNewConsultantForm({ ...newConsultantForm, originalFeeUsd: v, revisedFeeUsd: v });
                }}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          )}

          <div>
            <label className={LABEL_CLS}>New Commencement Date *</label>
            <input
              type="date"
              value={newConsultantForm.commencementDate}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, commencementDate: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>New Completion Date</label>
            <input
              type="date"
              value={newConsultantForm.originalCompletionDate}
              onChange={(e) =>
                setNewConsultantForm({
                  ...newConsultantForm,
                  originalCompletionDate: e.target.value,
                  revisedCompletionDate: e.target.value
                })
              }
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>Resident Engineer Name</label>
            <input
              type="text"
              value={newConsultantForm.residentEngineerName}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, residentEngineerName: e.target.value })}
              className={INPUT_CLS}
            />
          </div>

          <div>
            <label className={LABEL_CLS}>Head Office Address</label>
            <input
              type="text"
              value={newConsultantForm.headOfficeAddress}
              onChange={(e) => setNewConsultantForm({ ...newConsultantForm, headOfficeAddress: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Confirm & Archive Predecessor
          </button>
        </div>
      </div>
    </div>
  );
}

export function HistoricalDossierModal({
  historical,
  onClose,
  isAdmin,
  isMasterAdmin,
  isMasterDirectorOrCpmAdmin,
  onDeletePersonnelFromDossier
}: {
  historical: HistoricalSupervisionConsultant | null;
  onClose: () => void;
  isAdmin: boolean;
  isMasterAdmin: boolean;
  isMasterDirectorOrCpmAdmin: boolean;
  onDeletePersonnelFromDossier: (histArchivedAt: string, pId: string, pName: string) => void;
}) {
  if (!historical) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 w-full max-w-2xl shadow-2xl my-8 space-y-4">
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{historical.firmName}</h3>
              <p className="text-xs text-slate-500">Archived Supervision Consultant Dossier</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 max-h-[68vh] overflow-y-auto pr-1 text-xs">
          <dl className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5">
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Contract Reference</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                {historical.contractRefNo || 'N/A'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Service Period</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                {historical.commencementDate || 'N/A'} — {historical.handoverDate || 'Archived'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Contract Fee (ETB)</dt>
              <dd className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {formatAccounting(historical.revisedFeeEtb || historical.originalFeeEtb || 0, 'ETB')}
              </dd>
            </div>
            {historical.enableUsdPayments && (
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500">Foreign Fee (USD)</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  ${formatAccounting(historical.revisedFeeUsd || historical.originalFeeUsd || 0, '')}
                </dd>
              </div>
            )}
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500">Transition Reason</dt>
              <dd className="text-right text-slate-700 dark:text-slate-300">
                {historical.transitionReason || historical.reasonForTransition || 'Service tenure concluded.'}
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="p-3">
              <span className="text-slate-500 text-[11px] block">Evaluation Score</span>
              <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {historical.evaluationScore || 80}%{' '}
                {isMasterDirectorOrCpmAdmin && `(Grade ${historical.officialGrade || 'B'})`}
              </span>
            </div>
            <div className="p-3">
              <span className="text-slate-500 text-[11px] block">SLA Compliance</span>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {historical.slaComplianceRatePct || 90}%
              </span>
            </div>
            <div className="p-3">
              <span className="text-slate-500 text-[11px] block">Archived Staff</span>
              <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {historical.personnel?.length || 0}
              </span>
            </div>
            <div className="p-3">
              <span className="text-slate-500 text-[11px] block">Archived Invoices</span>
              <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {historical.invoices?.length || 0}
              </span>
            </div>
          </div>

          {historical.contractAmountSchedule?.condition1 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Archived Contract Baseline Schedule
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-400 font-sans block">Staff Fees</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatAccounting(
                      historical.contractAmountSchedule.condition1.feesTimeBased ||
                        historical.contractAmountSchedule.condition1.summary?.fees ||
                        0,
                      'ETB'
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-sans block">Reimbursables</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatAccounting(
                      historical.contractAmountSchedule.condition1.reimbursableTotal ||
                        historical.contractAmountSchedule.condition1.summary?.reimbursableExpenses ||
                        0,
                      'ETB'
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-sans block">Cont. + VAT</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatAccounting(
                      (historical.contractAmountSchedule.condition1.summary?.contingency || 0) +
                        (historical.contractAmountSchedule.condition1.summary?.vat || 0),
                      'ETB'
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-sans block">Total Baseline</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {formatAccounting(
                      historical.contractAmountSchedule.condition1.summary?.subTotal ||
                        historical.revisedFeeEtb ||
                        historical.originalFeeEtb ||
                        0,
                      'ETB'
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {isAdmin && historical.submittalKpis && historical.submittalKpis.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Archived Submittals & SLA ({historical.submittalKpis.length})
                </span>
                <span className="text-slate-500">
                  Avg Turnaround: {historical.evaluationSummary?.avgTurnaroundDays || 5.0} days
                </span>
              </div>
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg px-3">
                {historical.submittalKpis.slice(0, 10).map((sub, sIdx) => (
                  <div key={sub.id || `sub_${sIdx}`} className="py-1.5 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.submittalNo}:</span>{' '}
                      <span className="text-slate-500">{sub.title}</span>
                    </div>
                    <span className="font-mono shrink-0 text-slate-600 dark:text-slate-300">
                      {sub.actualDays !== undefined ? `${sub.actualDays}d` : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h4 className="font-semibold text-slate-700 dark:text-slate-200">
              Recorded Personnel Roster ({historical.personnel?.length || 0})
            </h4>
            {!historical.personnel || historical.personnel.length === 0 ? (
              <p className="text-slate-400 py-3 text-center">No personnel records attached.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg px-3">
                {historical.personnel.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {p.name} <span className="text-slate-500 font-normal">({p.position})</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p.category} · {p.status}
                      </div>
                    </div>
                    {isMasterAdmin && (
                      <button
                        type="button"
                        onClick={() => onDeletePersonnelFromDossier(historical.archivedAt, p.id, p.name)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
          >
            Close Dossier
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReplacePersonnelModal({
  isOpen,
  onClose,
  personnelToReplace,
  replaceForm,
  setReplaceForm,
  formError,
  onConfirm
}: {
  isOpen: boolean;
  onClose: () => void;
  personnelToReplace: ConsultantPersonnel | null;
  replaceForm: ReplacePersonnelFormState;
  setReplaceForm: React.Dispatch<React.SetStateAction<ReplacePersonnelFormState>>;
  formError: string | null;
  onConfirm: () => void;
}) {
  if (!isOpen || !personnelToReplace) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 w-full max-w-2xl shadow-2xl my-8 space-y-4">
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-blue-600" />
              Replace Assigned Personnel
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Predecessor: <strong>{personnelToReplace.name}</strong> ({personnelToReplace.position})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {formError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[65vh] overflow-y-auto pr-1">
          <div>
            <label className={LABEL_CLS}>Effective Handover Date *</label>
            <input
              type="date"
              value={replaceForm.replacementDate}
              onChange={(e) => setReplaceForm({ ...replaceForm, replacementDate: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Replacement Reason</label>
            <input
              type="text"
              value={replaceForm.reason}
              onChange={(e) => setReplaceForm({ ...replaceForm, reason: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Incoming Successor Full Name *</label>
            <input
              type="text"
              placeholder="e.g. Eng. Dawit Kebede"
              value={replaceForm.successorName}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorName: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Specific Position *</label>
            <input
              type="text"
              value={replaceForm.successorPosition}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorPosition: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Category</label>
            <select
              value={replaceForm.successorCategory}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorCategory: e.target.value })}
              className={INPUT_CLS}
            >
              <option value="Key Personnel">Key Personnel</option>
              <option value="Non-Key Personnel">Non-Key Personnel</option>
              <option value="Sub-Professional Staff">Sub-Professional Staff</option>
              <option value="Support Staff">Support Staff</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Qualifications</label>
            <input
              type="text"
              value={replaceForm.successorQualification}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorQualification: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Years of Experience</label>
            <input
              type="number"
              value={replaceForm.successorExperience}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorExperience: Number(e.target.value) || 0 })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Allocated Man-Months</label>
            <input
              type="number"
              value={replaceForm.successorAllocatedMM}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorAllocatedMM: Number(e.target.value) || 0 })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Initial Expended Man-Months</label>
            <input
              type="number"
              value={replaceForm.successorInputMM}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorInputMM: Number(e.target.value) || 0 })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Phone</label>
            <input
              type="text"
              value={replaceForm.successorPhone}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorPhone: e.target.value })}
              className={`${INPUT_CLS} font-mono`}
            />
          </div>
          <div>
            <label className={LABEL_CLS}>Email</label>
            <input
              type="email"
              value={replaceForm.successorEmail}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorEmail: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Site Station</label>
            <input
              type="text"
              value={replaceForm.successorSiteStation}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorSiteStation: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={LABEL_CLS}>Handover Remarks</label>
            <textarea
              rows={2}
              value={replaceForm.successorRemarks}
              onChange={(e) => setReplaceForm({ ...replaceForm, successorRemarks: e.target.value })}
              className={INPUT_CLS}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Confirm Replacement
          </button>
        </div>
      </div>
    </div>
  );
}
