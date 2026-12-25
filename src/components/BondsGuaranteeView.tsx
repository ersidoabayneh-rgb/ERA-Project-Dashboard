import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Plus,
  Trash2,
  AlertTriangle,
  Landmark,
  FileText,
  Download,
  Eye,
  Paperclip,
  X,
  CheckCircle2,
  Clock,
  Pencil,
  Check,
  Search,
  ChevronDown,
} from 'lucide-react';
import {
  Project,
  BondGuarantee,
  formatAccounting,
  FinancialInstitute,
  GuarantyPolicyCategory,
  BondSecurityType,
  BondAttachment,
  User,
} from '../types';
import { DEFAULT_FINANCIAL_INSTITUTES } from '../data/defaultFinancialInstitutes';
import { DEFAULT_GUARANTY_POLICY_CATEGORIES } from '../data/defaultGuarantyCategories';
import FinancialInstitutesAndGuarantiesModal from './FinancialInstitutesAndGuarantiesModal';
import { generateBondGuaranteePdf } from '../lib/bondPdfGenerator';
import { getBondEvaluation, isBondRecoveredOrReturned } from '../lib/bondUtils';

interface BondsGuaranteeViewProps {
  project: Project;
  currentUser?: User;
  onUpdateBonds: (bonds: BondGuarantee[]) => void;
}

type StatusFilter = 'all' | 'active' | 'attention' | 'released';

const STORAGE_KEY_INSTITUTES = 'era_financial_institutes_v1';
const STORAGE_KEY_GUARANTIES = 'era_guaranty_categories_v1';

const SECURITY_CATEGORIES: { value: BondSecurityType; label: string }[] = [
  { value: 'Unconditional Guarantee', label: 'Unconditional Guarantee' },
  { value: 'Conditional Guarantee', label: 'Conditional Guarantee' },
  { value: 'Unconditional Bond', label: 'Unconditional Bond' },
  { value: 'Conditional Bond', label: 'Conditional Bond' },
  { value: 'Insurance', label: 'Insurance Policy' },
];

export default function BondsGuaranteeView({
  project,
  currentUser,
  onUpdateBonds,
}: BondsGuaranteeViewProps) {
  const isAuthorizedAuditAdmin =
    currentUser?.role === 'master_admin' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === 'directorate_admin' ||
    currentUser?.role === 'cpm_admin';

  const bonds = project.bonds || [];
  const [isRegistryModalOpen, setIsRegistryModalOpen] = useState(false);
  const [registryInitialTab, setRegistryInitialTab] = useState<'institutes' | 'guaranties'>(
    'guaranties'
  );
  const [previewPdfModalBond, setPreviewPdfModalBond] = useState<BondGuarantee | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [institutes, setInstitutes] = useState<FinancialInstitute[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_INSTITUTES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to load institutes in BondsGuaranteeView', e);
    }
    return DEFAULT_FINANCIAL_INSTITUTES;
  });

  const [guaranties, setGuaranties] = useState<GuarantyPolicyCategory[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_GUARANTIES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to load guaranties in BondsGuaranteeView', e);
    }
    return DEFAULT_GUARANTY_POLICY_CATEGORIES;
  });

  const reloadRegistry = () => {
    try {
      const savedInst = localStorage.getItem(STORAGE_KEY_INSTITUTES);
      if (savedInst) setInstitutes(JSON.parse(savedInst));

      const savedGuar = localStorage.getItem(STORAGE_KEY_GUARANTIES);
      if (savedGuar) setGuaranties(JSON.parse(savedGuar));
    } catch (e) {
      console.warn('Error reloading registry', e);
    }
  };

  const handleFieldChange = (
    idx: number,
    field: keyof BondGuarantee,
    value: string | number
  ) => {
    const updated = bonds.map((b, i) => {
      if (i !== idx) return b;
      const processedValue =
        field === 'amount' || field === 'amountUsd' ? parseFloat(String(value)) || 0 : value;
      const item: BondGuarantee = { ...b, [field]: processedValue };

      if (field === 'type' && value) {
        const lower = String(value).toLowerCase();
        const matchedCategory = guaranties.find((g) => g.name.toLowerCase() === lower);
        if (matchedCategory) {
          item.category = matchedCategory.category;
        } else if (
          lower.includes('insurance') ||
          lower.includes('policy') ||
          lower.includes('car')
        ) {
          item.category = 'Insurance';
        } else if (lower.includes('unconditional') && lower.includes('bond')) {
          item.category = 'Unconditional Bond';
        } else if (lower.includes('conditional') && lower.includes('bond')) {
          item.category = 'Conditional Bond';
        } else if (lower.includes('bond')) {
          item.category = 'Unconditional Bond';
        } else if (lower.includes('conditional')) {
          item.category = 'Conditional Guarantee';
        } else {
          item.category = 'Unconditional Guarantee';
        }
      }

      if (field === 'bank' && value) {
        const matchedInst = institutes.find(
          (inst) => inst.name.toLowerCase() === String(value).toLowerCase()
        );
        if (
          matchedInst &&
          matchedInst.knownBranches &&
          matchedInst.knownBranches.length > 0 &&
          !item.issuingBranch
        ) {
          item.issuingBranch = matchedInst.knownBranches[0];
        }
      }

      if (field === 'expireDate' && value) {
        if (!isBondRecoveredOrReturned(item.status) && item.status !== 'N/A') {
          const exp = new Date(String(value));
          const now = new Date();
          if (exp < now) {
            item.status = 'Expired';
          } else if (item.status === 'Expired') {
            item.status = 'Valid';
          }
        }
      }

      return item;
    });
    onUpdateBonds(updated);
  };

  const handleAddField = (category: BondSecurityType = 'Unconditional Guarantee') => {
    let defaultType = 'Unconditional Performance Bank Guarantee';
    if (category === 'Conditional Guarantee') defaultType = 'Conditional Performance Guarantee';
    else if (category === 'Unconditional Bond') defaultType = 'Unconditional Performance Bond';
    else if (category === 'Conditional Bond') defaultType = 'Conditional Performance Bond';
    else if (category === 'Insurance') defaultType = 'CAR Policy (Contractor All Risk Policy)';

    const defaultBank =
      category === 'Insurance'
        ? 'Ethiopian Insurance Corporation (EIC)'
        : 'Commercial Bank of Ethiopia (CBE)';

    const defaultBranch = category === 'Insurance' ? 'Main City Branch' : 'Finfinne Main Branch';

    const newSno = bonds.length + 1;
    const refNo = `ERA/SEC/${project.id.slice(0, 6).toUpperCase()}/${newSno
      .toString()
      .padStart(3, '0')}`;

    const initialPdfAttachment: BondAttachment = {
      id: `att-pdf-${Date.now()}`,
      name: `${category.replace(/\s+/g, '_')}_Ref_${refNo.replace(/\//g, '_')}.pdf`,
      size: '148 KB',
      uploadedAt: new Date().toISOString(),
      fileType: 'application/pdf',
    };

    const newBond: BondGuarantee = {
      sno: newSno,
      type: defaultType,
      category,
      bank: defaultBank,
      issuingBranch: defaultBranch,
      amount: 0,
      amountUsd: 0,
      issueDate: new Date().toISOString().split('T')[0],
      expireDate: new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
      status: 'Valid',
      policyOrBondRefNo: refNo,
      attachments: [initialPdfAttachment],
      pdfGenerated: true,
    };

    const next = [...bonds, newBond];
    onUpdateBonds(next);
    setStatusFilter('all');
    setSearchQuery('');
    setEditingIndex(next.length - 1);
    setIsAddMenuOpen(false);
  };

  const handleDeleteBond = (idx: number) => {
    onUpdateBonds(bonds.filter((_, i) => i !== idx));
    if (editingIndex === idx) {
      setEditingIndex(null);
    } else if (editingIndex !== null && editingIndex > idx) {
      setEditingIndex(editingIndex - 1);
    }
  };

  const handleDownloadPdf = (bond: BondGuarantee) => {
    if (!isAuthorizedAuditAdmin) return;
    setErrorMessage(null);
    try {
      const doc = generateBondGuaranteePdf(bond, project);
      const safeName = (bond.type || 'Security_Instrument').replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`ERA_${safeName}_${bond.policyOrBondRefNo || bond.sno}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF', err);
      setErrorMessage('Could not generate the PDF certificate. Please try again.');
    }
  };

  const handleFileUpload = (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const reader = new FileReader();

    reader.onload = (uploadEvent) => {
      const dataUrl = uploadEvent.target?.result as string;
      const newAttachment: BondAttachment = {
        id: `att-${Date.now()}`,
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
        dataUrl,
        uploadedAt: new Date().toISOString(),
        fileType: file.type || 'application/pdf',
      };

      const updated = bonds.map((b, i) =>
        i === idx ? { ...b, attachments: [...(b.attachments || []), newAttachment] } : b
      );
      onUpdateBonds(updated);
    };

    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteAttachment = (bondIdx: number, attachmentId: string) => {
    const updated = bonds.map((b, i) =>
      i === bondIdx
        ? { ...b, attachments: (b.attachments || []).filter((a) => a.id !== attachmentId) }
        : b
    );
    onUpdateBonds(updated);
  };

  // Summary Metrics & Filtered List
  const evaluatedBonds = useMemo(
    () =>
      bonds.map((bond, idx) => ({
        bond,
        idx,
        evalRes: getBondEvaluation(bond, 45),
      })),
    [bonds]
  );

  const summary = useMemo(() => {
    let activeCount = 0;
    let expiredCount = 0;
    let expiringCount = 0;
    let releasedCount = 0;
    let activeEtb = 0;
    let activeUsd = 0;

    evaluatedBonds.forEach(({ bond, evalRes }) => {
      if (evalRes.isRecoveredOrReturned) {
        releasedCount += 1;
        return;
      }
      if (evalRes.isNA) return;

      if (evalRes.isExpired) expiredCount += 1;
      else if (evalRes.isExpiringSoon) expiringCount += 1;
      else activeCount += 1;

      activeEtb += Number(bond.amount) || 0;
      activeUsd += Number(bond.amountUsd) || 0;
    });

    return {
      total: bonds.length,
      activeCount,
      expiredCount,
      expiringCount,
      attentionCount: expiredCount + expiringCount,
      releasedCount,
      activeEtb,
      activeUsd,
    };
  }, [evaluatedBonds, bonds.length]);

  const filteredBonds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedBonds.filter(({ bond, evalRes }) => {
      if (statusFilter === 'active') {
        if (evalRes.isExpired || evalRes.isExpiringSoon || evalRes.isRecoveredOrReturned || evalRes.isNA) {
          return false;
        }
      } else if (statusFilter === 'attention') {
        if (!evalRes.hasWarning) return false;
      } else if (statusFilter === 'released') {
        if (!evalRes.isRecoveredOrReturned && !evalRes.isNA) return false;
      }

      if (!q) return true;
      return (
        (bond.type || '').toLowerCase().includes(q) ||
        (bond.bank || '').toLowerCase().includes(q) ||
        (bond.issuingBranch || '').toLowerCase().includes(q) ||
        (bond.policyOrBondRefNo || '').toLowerCase().includes(q) ||
        (bond.category || '').toLowerCase().includes(q)
      );
    });
  }, [evaluatedBonds, statusFilter, searchQuery]);

  const getValidityProgress = (issueDate?: string, expireDate?: string): number => {
    if (!issueDate || !expireDate) return 0;
    const start = new Date(issueDate).getTime();
    const end = new Date(expireDate).getTime();
    if (isNaN(start) || isNaN(end) || end <= start) return 0;
    const remainingRatio = (end - Date.now()) / (end - start);
    return Math.max(0, Math.min(100, remainingRatio * 100));
  };

  return (
    <div className="space-y-5">
      {/* Global Datalists */}
      <datalist id="registered-guaranty-categories">
        {guaranties.map((g) => (
          <option key={g.id} value={g.name}>
            {g.category}: {g.name}
          </option>
        ))}
      </datalist>

      <datalist id="registered-financial-institutes">
        {institutes.map((i) => (
          <option key={i.id} value={i.name}>
            {i.type || 'Bank'} · {i.name}
          </option>
        ))}
      </datalist>

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Bonds, Guarantees &amp; Insurance
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track contractor securities, bank guarantees, expiry dates, and attached certificates.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              setRegistryInitialTab('institutes');
              setIsRegistryModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Landmark className="w-3.5 h-3.5 text-slate-500" />
            Institutes Registry
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsAddMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Security
              <ChevronDown className="w-3.5 h-3.5 opacity-75" />
            </button>

            {isAddMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setIsAddMenuOpen(false)}
                />
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-30">
                  {SECURITY_CATEGORIES.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => handleAddField(cat.value)}
                      className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Inline Error Banner */}
      {errorMessage && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Unboxed 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Securities
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {summary.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.activeCount} valid · {summary.releasedCount} recovered/returned
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active Coverage (ETB)
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {formatAccounting(summary.activeEtb, 'ETB ')}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Active guarantees &amp; bonds
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active Coverage (USD)
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {summary.activeUsd > 0 ? `$${formatAccounting(summary.activeUsd, '')}` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Foreign currency portion
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Expiry Alerts
          </div>
          <div
            className={`mt-1 text-lg font-bold tabular-nums ${
              summary.expiredCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : summary.expiringCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.attentionCount > 0 ? `${summary.attentionCount} Need Action` : 'All Valid'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.expiredCount} expired · {summary.expiringCount} expiring ≤ 45d
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {bonds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 self-start">
            {(
              [
                { id: 'all', label: `All (${bonds.length})` },
                { id: 'active', label: `Active (${summary.activeCount})` },
                { id: 'attention', label: `Attention (${summary.attentionCount})` },
                { id: 'released', label: `Recovered / Returned (${summary.releasedCount})` },
              ] as { id: StatusFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, bank, branch, ref..."
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      )}

      {/* Bond & Policy Cards */}
      {bonds.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
            No bonds or insurance policies recorded
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add performance guarantees, advance payment bonds, retention securities, or contractor insurance policies to track validity and documents.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => handleAddField('Unconditional Guarantee')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Security
            </button>
          </div>
        </div>
      ) : filteredBonds.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No securities match your current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBonds.map(({ bond, idx, evalRes }) => {
            const isEditing = editingIndex === idx;
            const category = bond.category || 'Unconditional Guarantee';
            const attachments = bond.attachments || [];
            const refCode =
              bond.policyOrBondRefNo || `ERA/SEC/${project.id.slice(0, 6)}/${bond.sno}`;
            const validityPct = getValidityProgress(bond.issueDate, bond.expireDate);

            const matchedInst = institutes.find(
              (i) => i.name.toLowerCase() === (bond.bank || '').toLowerCase()
            );
            const suggestedBranches = matchedInst?.knownBranches || [
              'Finfinne Main Branch',
              'Main City Branch',
              'Bole Branch',
              'Kazanchis Branch',
              'Legehar Branch',
              'Adama Branch',
              'Hawassa Branch',
              'Bahir Dar Branch',
            ];

            let statusLabel = 'Active & Valid';
            let statusColor = 'text-emerald-700 dark:text-emerald-400';
            let StatusIcon = CheckCircle2;

            if (evalRes.isRecoveredOrReturned) {
              const stLower = String(bond.status || '').toLowerCase();
              statusLabel =
                stLower.includes('returned') && !stLower.includes('recovered')
                  ? 'Returned'
                  : 'Recovered';
              statusColor = 'text-emerald-700 dark:text-emerald-400';
            } else if (evalRes.isNA) {
              statusLabel = 'N/A';
              statusColor = 'text-slate-500 dark:text-slate-400';
            } else if (evalRes.isExpired) {
              statusLabel =
                evalRes.daysLeft !== null
                  ? `Expired (${Math.abs(evalRes.daysLeft)}d ago)`
                  : 'Expired';
              statusColor = 'text-rose-600 dark:text-rose-400';
              StatusIcon = AlertTriangle;
            } else if (evalRes.isExpiringSoon) {
              statusLabel = `Expiring in ${evalRes.daysLeft ?? 0}d`;
              statusColor = 'text-amber-700 dark:text-amber-400';
              StatusIcon = Clock;
            } else if (evalRes.daysLeft !== null) {
              statusLabel = `Valid · ${evalRes.daysLeft}d left`;
            }

            return (
              <div
                key={`${bond.sno || idx}-${idx}`}
                className={`bg-white dark:bg-slate-900 border rounded-xl transition ${
                  evalRes.isExpired
                    ? 'border-rose-300 dark:border-rose-900/70'
                    : evalRes.isExpiringSoon
                      ? 'border-amber-300 dark:border-amber-900/70'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {!isEditing ? (
                  /* CLEAN READABLE VIEW MODE */
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Kicker + Title + Bank/Branch */}
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-400">
                            #{bond.sno || idx + 1}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{refCode}</span>
                        </div>

                        <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                          {bond.type || 'Untitled Security Instrument'}
                        </h3>

                        <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {bond.bank || 'No institution assigned'}
                          </span>
                          {bond.issuingBranch && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{bond.issuingBranch}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Middle: Financial Coverage & Expiry */}
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-6 lg:gap-8 shrink-0">
                        <div className="tabular-nums">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Coverage Amount
                          </div>
                          <div className="text-sm font-bold text-slate-900 dark:text-zinc-100 font-mono">
                            ETB {formatAccounting(bond.amount, '')}
                          </div>
                          {(bond.amountUsd || 0) > 0 && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              USD ${formatAccounting(bond.amountUsd || 0, '')}
                            </div>
                          )}
                        </div>

                        <div className="tabular-nums min-w-[140px]">
                          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColor}`}>
                            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{statusLabel}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                            Exp: {bond.expireDate || '—'}
                          </div>
                          {!evalRes.isRecoveredOrReturned && !evalRes.isNA && (
                            <div className="mt-1.5 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                whileInView={{ width: `${evalRes.isExpired ? 100 : validityPct}%` }}
                                viewport={{ once: true }}
                                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                                className={`h-full rounded-full ${
                                  evalRes.isExpired
                                    ? 'bg-rose-500'
                                    : evalRes.isExpiringSoon
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                }`}
                              />
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewPdfModalBond(bond)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition inline-flex items-center gap-1 cursor-pointer"
                            title="Preview certificate"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Preview</span>
                          </button>

                          {isAuthorizedAuditAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(bond)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition inline-flex items-center gap-1 cursor-pointer"
                              title="Download official PDF"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">PDF</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setEditingIndex(idx)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteBond(idx)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                            title="Delete security"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Concise Attachment Bar + Expiring Warning */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
                        {attachments.length === 0 ? (
                          <span>No scanned PDF attached</span>
                        ) : (
                          attachments.map((att) => (
                            <span key={att.id} className="inline-flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              {att.dataUrl ? (
                                <a
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="text-slate-700 dark:text-slate-300 hover:text-indigo-600 underline-offset-2 hover:underline truncate max-w-[180px]"
                                  title={att.name}
                                >
                                  {att.name}
                                </a>
                              ) : (
                                <span
                                  className="text-slate-700 dark:text-slate-300 truncate max-w-[180px]"
                                  title={att.name}
                                >
                                  {att.name}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteAttachment(idx, att.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Remove attachment"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      <label className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 cursor-pointer">
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Attach PDF</span>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={(e) => handleFileUpload(idx, e)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {evalRes.isExpiringSoon && (
                      <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5 pt-0.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Expiring within 45 days. Contact the issuing institution to renew or extend validity.
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  /* CLEAN FOCUSED EDIT MODE */
                  <div className="p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                        Editing Security #{bond.sno || idx + 1}
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingIndex(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Done
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Security / Policy Title
                        </label>
                        <input
                          type="text"
                          list="registered-guaranty-categories"
                          value={bond.type}
                          onChange={(e) => handleFieldChange(idx, 'type', e.target.value)}
                          placeholder="e.g. Performance Guarantee, CAR Policy..."
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Category
                        </label>
                        <select
                          value={category}
                          onChange={(e) =>
                            handleFieldChange(idx, 'category', e.target.value as BondSecurityType)
                          }
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        >
                          {SECURITY_CATEGORIES.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Status
                        </label>
                        <select
                          value={bond.status}
                          onChange={(e) => handleFieldChange(idx, 'status', e.target.value)}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="Valid">Valid</option>
                          <option value="Recovered">Recovered</option>
                          <option value="Returned">Returned</option>
                          <option value="Expired">Expired</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          {category === 'Insurance' ? 'Insurance Company' : 'Financial Institution'}
                        </label>
                        <input
                          type="text"
                          list="registered-financial-institutes"
                          value={bond.bank}
                          onChange={(e) => handleFieldChange(idx, 'bank', e.target.value)}
                          placeholder="e.g. Commercial Bank of Ethiopia"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Issuing Branch
                        </label>
                        <input
                          type="text"
                          list={`branches-list-${idx}`}
                          value={bond.issuingBranch || ''}
                          onChange={(e) =>
                            handleFieldChange(idx, 'issuingBranch', e.target.value)
                          }
                          placeholder="e.g. Finfinne Main Branch"
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                        <datalist id={`branches-list-${idx}`}>
                          {suggestedBranches.map((br, bIdx) => (
                            <option key={bIdx} value={br} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          ETB Amount
                        </label>
                        <input
                          type="text"
                          value={formatAccounting(bond.amount, '')}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value.replace(/,/g, '')) || 0;
                            handleFieldChange(idx, 'amount', val);
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          USD Amount
                        </label>
                        <input
                          type="text"
                          value={formatAccounting(bond.amountUsd || 0, '')}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value.replace(/,/g, '')) || 0;
                            handleFieldChange(idx, 'amountUsd', val);
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Reference No.
                        </label>
                        <input
                          type="text"
                          value={refCode}
                          onChange={(e) =>
                            handleFieldChange(idx, 'policyOrBondRefNo', e.target.value)
                          }
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Issue Date
                        </label>
                        <input
                          type="date"
                          value={bond.issueDate || ''}
                          onChange={(e) => handleFieldChange(idx, 'issueDate', e.target.value)}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Expiry Date
                        </label>
                        <input
                          type="date"
                          value={bond.expireDate || ''}
                          onChange={(e) => handleFieldChange(idx, 'expireDate', e.target.value)}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Security Instrument Certificate Preview Modal */}
      {previewPdfModalBond && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl shadow-xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-zinc-100 text-sm">
                  Security Instrument Summary
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {previewPdfModalBond.policyOrBondRefNo ||
                    `ERA/SEC/${project.id.slice(0, 6)}/${previewPdfModalBond.sno}`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {isAuthorizedAuditAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(previewPdfModalBond)}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewPdfModalBond(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="text-center pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Ethiopian Roads Administration
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {previewPdfModalBond.type}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {previewPdfModalBond.category || 'Unconditional Guarantee'}
                </div>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800">
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Project</dt>
                  <dd className="font-semibold text-slate-900 dark:text-zinc-100 text-right">
                    {project.name}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Contractor</dt>
                  <dd className="font-medium text-slate-800 dark:text-slate-200 text-right">
                    {project.contractor || 'N/A'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Issuing Institution</dt>
                  <dd className="font-semibold text-slate-900 dark:text-zinc-100 text-right">
                    {previewPdfModalBond.bank}
                    {previewPdfModalBond.issuingBranch
                      ? ` · ${previewPdfModalBond.issuingBranch}`
                      : ''}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Certified Amount (ETB)</dt>
                  <dd className="font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                    ETB {formatAccounting(previewPdfModalBond.amount, '')}
                  </dd>
                </div>
                {previewPdfModalBond.amountUsd && previewPdfModalBond.amountUsd > 0 ? (
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Certified Amount (USD)</dt>
                    <dd className="font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                      USD ${formatAccounting(previewPdfModalBond.amountUsd, '')}
                    </dd>
                  </div>
                ) : null}
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Issue Date</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {previewPdfModalBond.issueDate || '—'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Expiry Date</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                    {previewPdfModalBond.expireDate || '—'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                  <dd className="font-semibold text-slate-900 dark:text-zinc-100">
                    {previewPdfModalBond.status}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* Financial Institutes & Policy Registry Modal */}
      <FinancialInstitutesAndGuarantiesModal
        isOpen={isRegistryModalOpen}
        onClose={() => setIsRegistryModalOpen(false)}
        initialTab={registryInitialTab}
        currentUser={currentUser}
        onRegistryUpdated={reloadRegistry}
      />
    </div>
  );
}
