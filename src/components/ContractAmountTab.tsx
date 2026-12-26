import React, { useState, useMemo, useEffect } from 'react';
import {
  DollarSign,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  Table,
  ExternalLink,
  Receipt,
  Sliders,
  AlertTriangle,
  Lock,
  Unlock,
  ArrowRightLeft,
  TrendingUp
} from 'lucide-react';
import { 
  Project, 
  SupervisionConsultantInfo, 
  ContractCondition1Data, 
  ContractStaffRateCondition1, 
  ContractReimbursableCondition1,
  ConsultantPersonnel,
  User
} from '../types';
import { 
  DEFAULT_CONDITION_1_DATA, 
  DEFAULT_CONDITION_1_STAFF,
  DEFAULT_CONDITION_1_DLP_STAFF,
  DEFAULT_CONDITION_1_REIMBURSABLES
} from '../data/defaultContractAmount';
import { ContractCurrencySplitSettingsPanel } from './ContractCurrencySplitSettingsPanel';

interface Props {
  project: Project;
  consultant?: SupervisionConsultantInfo;
  isReadonly?: boolean;
  currentUser?: User | null;
  onUpdateProject?: (updates: Partial<Project>, section?: string) => void;
  onNavigateToInvoices?: () => void;
  onNavigateToPersonnel?: () => void;
  onNavigateToHistory?: () => void;
  viewCurrency?: 'ETB' | 'USD';
  exchangeRate?: number;
  onCurrencyToggle?: (newCurrency: 'ETB' | 'USD') => void;
  onSaveExchangeRate?: (newRate: number) => void;
  onToggleUsdPayments?: () => void;
  isUsdEnabled?: boolean;
  onToggleUsdEnabled?: (enabled: boolean) => void;
}

export const ContractAmountTab: React.FC<Props> = ({ 
  project, 
  consultant: propConsultant, 
  isReadonly = false,
  currentUser,
  onUpdateProject,
  onNavigateToInvoices,
  onNavigateToHistory,
  exchangeRate,
  onSaveExchangeRate,
  onToggleUsdPayments,
  isUsdEnabled: propIsUsdEnabled,
  onToggleUsdEnabled
}) => {
  if (!project) return <div className="p-8 text-center text-slate-500 font-medium">Loading project contract data...</div>;

  const consultant: SupervisionConsultantInfo = propConsultant || project.supervisionConsultant || {
    firmName: project.consultant || 'Supervision Consultant',
    enableUsdPayments: false,
    personnel: [],
    invoices: [],
    contractRefNo: 'ERA/SC/01',
    contractSignDate: project.signDate || '',
    commencementDate: project.startDate || '',
    originalCompletionDate: '',
    originalFeeEtb: 24844868.19
  };

  const savedSchedule = consultant.contractAmountSchedule?.condition1;

  // Initialize Condition 1 State with independent Construction and DLP staff schedules
  const [c1Data, setC1Data] = useState<ContractCondition1Data>(() => {
    let cachedContingency: number | undefined;
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`era_contract_contingency_${project.id}`);
        if (stored) {
          const parsed = parseFloat(stored);
          if (!isNaN(parsed)) cachedContingency = parsed;
        }
      } catch (e) {}
    }

    if (savedSchedule) {
      const hasOldPlaceholder = savedSchedule.reimbursableList && savedSchedule.reimbursableList.length === 3 && savedSchedule.reimbursableList[0].item === 'Per diem';
      const reimbList = savedSchedule.reimbursableList && savedSchedule.reimbursableList.length > 0 && !hasOldPlaceholder
        ? savedSchedule.reimbursableList.map(r => ({
            ...r,
            description: r.description || r.item,
            item: r.item || r.description || '',
            amountEtb: r.amountEtb ?? r.contractAmount ?? 0,
            contractAmount: r.amountEtb ?? r.contractAmount ?? 0
          }))
        : DEFAULT_CONDITION_1_REIMBURSABLES;
      
      const staffList = savedSchedule.staffFees && savedSchedule.staffFees.length > 0
        ? savedSchedule.staffFees
        : DEFAULT_CONDITION_1_STAFF;

      const dlpStaffList = savedSchedule.dlpStaffFees && savedSchedule.dlpStaffFees.length > 0
        ? savedSchedule.dlpStaffFees
        : (savedSchedule.staffFees && savedSchedule.staffFees.some(s => (s.mmDlp || 0) > 0))
          ? savedSchedule.staffFees.filter(s => (s.mmDlp || 0) > 0).map(s => ({
              ...s,
              id: s.id?.startsWith('dlp_') ? s.id : `dlp_${s.id}`,
              mmConstr: 0,
              totalMm: s.mmDlp,
              totalEtb: (Number(s.mmDlp) || 0) * (Number(s.rateEtb) || 0),
              totalUsd: (Number(s.mmDlp) || 0) * (Number(s.rateUsd) || 0)
            }))
          : DEFAULT_CONDITION_1_DLP_STAFF;

      return {
        ...DEFAULT_CONDITION_1_DATA,
        ...savedSchedule,
        contingencyPct: savedSchedule.contingencyPct ?? cachedContingency ?? 10,
        reimbursableList: reimbList,
        staffFees: staffList,
        dlpStaffFees: dlpStaffList
      };
    }
    return {
      ...DEFAULT_CONDITION_1_DATA,
      contingencyPct: cachedContingency ?? DEFAULT_CONDITION_1_DATA.contingencyPct ?? 10,
      reimbursableList: DEFAULT_CONDITION_1_REIMBURSABLES,
      staffFees: DEFAULT_CONDITION_1_STAFF,
      dlpStaffFees: DEFAULT_CONDITION_1_DLP_STAFF
    };
  });

  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [saveValidationWarning, setSaveValidationWarning] = useState<string | null>(null);
  const [reimbSyncStatus, setReimbSyncStatus] = useState<{
    status: 'synced' | 'error' | 'syncing';
    message?: string;
    invalidRowId?: string;
    lastRecalculatedAt?: string;
  }>({
    status: 'synced',
    message: 'Sub Total 2 synchronized with Fee Invoices'
  });
  const [activeTableTab, setActiveTableTab] = useState<'summary' | 'construction' | 'reimbursable' | 'dlp' | 'all' | 'currency_split'>('summary');
  const [isSplitSettingsOpen, setIsSplitSettingsOpen] = useState(false);
  const [isLockDialogOpen, setIsLockDialogOpen] = useState(false);
  const [lockJustificationInput, setLockJustificationInput] = useState(
    'Contract amount, staffing remuneration rates, reimbursables, and baseline figures officially validated and locked by Directorate Admin.'
  );
  const [pendingConfirmAction, setPendingConfirmAction] = useState<{
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const isMasterAdmin = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toLowerCase().trim();
    const username = (currentUser.username || '').toLowerCase().trim();
    const email = (currentUser.email || '').toLowerCase().trim();
    return (
      role === 'master_admin' ||
      role === 'master admin' ||
      role === 'admin' ||
      username === 'proj_1781786415663' ||
      username.includes('ersido') ||
      email.includes('ersido')
    );
  }, [currentUser]);

  const canLockContract = useMemo(() => {
    if (!currentUser) return false;
    const role = (currentUser.role || '').toLowerCase().trim();
    return (
      isMasterAdmin ||
      role === 'directorate_admin' ||
      role === 'directorate admin' ||
      role === 'cpm_admin' ||
      role === 'cpm admin'
    );
  }, [currentUser, isMasterAdmin]);

  const isLocked = Boolean(project.isAmountLocked || c1Data.isLocked || consultant.isContractLocked);
  const effectiveReadonly = isReadonly || isLocked;

  const handleToggleLockContract = () => {
    if (isLocked) {
      if (!isMasterAdmin) {
        setSaveValidationWarning('Contract Data Locked Policy: Once validated and locked by Directorate or Master Admin, modifications are frozen. Only Master Admin can unlock.');
        return;
      }
      const updatedC1: ContractCondition1Data = {
        ...c1Data,
        isLocked: false,
        validatedAt: undefined,
        validatedBy: undefined
      };
      setC1Data(updatedC1);
      if (onUpdateProject && consultant) {
        onUpdateProject({
          isAmountLocked: false,
          supervisionConsultant: {
            ...consultant,
            isContractLocked: false,
            contractAmountSchedule: {
              ...consultant.contractAmountSchedule,
              condition1: updatedC1
            }
          }
        }, 'Unlocked and reverted Supervision Consultant contract data validation by Master Admin');
      }
      setSaveSuccessMessage('Contract validation unlocked by Master Admin.');
      setTimeout(() => setSaveSuccessMessage(null), 4000);
      return;
    }

    if (!canLockContract) {
      setSaveValidationWarning('You do not have permission to validate and lock contract data.');
      return;
    }
    setIsLockDialogOpen(prev => !prev);
  };

  const handleConfirmLockContract = () => {
    const justification = lockJustificationInput.trim() || 'Official contract validation and lock.';
    const updatedC1: ContractCondition1Data = {
      ...c1Data,
      isLocked: true,
      lockJustification: justification,
      validatedAt: new Date().toISOString(),
      validatedBy: currentUser?.username || 'Directorate Admin'
    };
    setC1Data(updatedC1);
    setIsLockDialogOpen(false);

    if (onUpdateProject && consultant) {
      onUpdateProject({
        isAmountLocked: true,
        supervisionConsultant: {
          ...consultant,
          isContractLocked: true,
          contractAmountSchedule: {
            ...consultant.contractAmountSchedule,
            condition1: updatedC1
          }
        }
      }, `Officially validated and locked Supervision Consultant contract data. Justification: ${justification}`);
    }
    setSaveSuccessMessage('Contract data officially validated and locked.');
    setTimeout(() => setSaveSuccessMessage(null), 4000);
  };

  // Modal state for adding a new staff position (supports independent Table 2 Construction and Table 3 DLP)
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false);
  const [addStaffTargetTable, setAddStaffTargetTable] = useState<'construction' | 'dlp'>('construction');
  const [newStaffCategory, setNewStaffCategory] = useState<'Key Professional' | 'Intermediate' | 'Support' | 'Head Office'>('Key Professional');
  const [newStaffNo, setNewStaffNo] = useState('');
  const [newStaffPosition, setNewStaffPosition] = useState('');
  const [newStaffName, setNewStaffName] = useState('To be nominated');
  const [newStaffMmConstr, setNewStaffMmConstr] = useState<number>(24);
  const [newStaffMmDlp, setNewStaffMmDlp] = useState<number>(1);
  const [newStaffRateEtb, setNewStaffRateEtb] = useState<number>(15000);
  const [newStaffRateUsd, setNewStaffRateUsd] = useState<number>(0);
  const [addMode, setAddMode] = useState<'staff' | 'subtable'>('staff');
  const [newSubTableTitle, setNewSubTableTitle] = useState('');

  // Show both ETB and USD columns/figures when USD option is selected on the contract
  const hasUsdOption = Boolean(consultant?.enableUsdPayments || project?.enableUsdPayments);
  
  // State-controlled USD column filter: controls whether USD columns should be rendered in the contract cost table
  const [internalUsdEnabled, setInternalUsdEnabled] = useState<boolean>(() => {
    if (propIsUsdEnabled !== undefined) return propIsUsdEnabled;
    return hasUsdOption;
  });

  useEffect(() => {
    if (propIsUsdEnabled !== undefined) {
      setInternalUsdEnabled(propIsUsdEnabled);
    }
  }, [propIsUsdEnabled]);

  const isUsdEnabled = propIsUsdEnabled !== undefined ? propIsUsdEnabled : internalUsdEnabled;

  const handleToggleUsdFilter = () => {
    const nextVal = !isUsdEnabled;
    setInternalUsdEnabled(nextVal);
    if (onToggleUsdEnabled) {
      onToggleUsdEnabled(nextVal);
    } else if (onToggleUsdPayments) {
      onToggleUsdPayments();
    } else if (onUpdateProject) {
      onUpdateProject({
        enableUsdPayments: nextVal,
        supervisionConsultant: {
          ...consultant,
          enableUsdPayments: nextVal
        }
      }, `${nextVal ? 'Enabled' : 'Disabled'} USD foreign currency remuneration option`);
    }
  };

  const effRate = exchangeRate && exchangeRate > 0 ? exchangeRate : (consultant?.exchangeRate || project?.usdExchangeRate || 125.0);
  const [rateInput, setRateInput] = useState<number>(effRate);

  useEffect(() => {
    setRateInput(effRate);
  }, [effRate]);

  // -------------------------------------------------------------
  // TABLE 2: COMPUTED CONSTRUCTION STAFF BREAKDOWNS & SUB-TOTALS
  // -------------------------------------------------------------
  const constructionSubtotals = useMemo(() => {
    const list = c1Data.staffFees || [];
    const defaultCats = ['Key Professional', 'Intermediate', 'Support', 'Head Office'];
    const set = new Set<string>(defaultCats);
    list.forEach(s => {
      if (s.category) set.add(s.category);
    });

    const cats = Array.from(set);
    const groups = cats.map(cat => {
      const rows = list.filter(s => {
        if (s.category === cat) return true;
        if (!s.category) {
          if (cat === 'Key Professional' && s.no?.startsWith('1.')) return true;
          if (cat === 'Intermediate' && s.no?.startsWith('2.')) return true;
          if (cat === 'Support' && s.no?.startsWith('3.')) return true;
          if (cat === 'Head Office' && s.no?.startsWith('4.')) return true;
        }
        return false;
      });
      const constrMm = rows.reduce((s, r) => s + (Number(r.mmConstr) || 0), 0);
      const constrEtb = rows.reduce((s, r) => s + ((Number(r.mmConstr) || 0) * (Number(r.rateEtb) || 0)), 0);
      const constrUsd = rows.reduce((s, r) => s + ((Number(r.mmConstr) || 0) * (Number(r.rateUsd) || 0)), 0);

      let label = cat;
      if (cat === 'Key Professional') label = '1. Key Professional Staff (Supervision & Management)';
      else if (cat === 'Intermediate') label = '2. Intermediate Technical Staff';
      else if (cat === 'Support') label = '3. Field & Laboratory Support Personnel';
      else if (cat === 'Head Office') label = '4. Head Office Support';

      return {
        categoryKey: cat,
        label,
        rows,
        constrMm,
        constrEtb,
        constrUsd
      };
    }).filter(g => g.rows.length > 0 || defaultCats.includes(g.categoryKey));

    const totalConstrMm = groups.reduce((s, g) => s + g.constrMm, 0);
    const totalConstrEtb = groups.reduce((s, g) => s + g.constrEtb, 0);
    const totalConstrUsd = groups.reduce((s, g) => s + (g.constrUsd || 0), 0);

    return {
      groups,
      totalConstrMm,
      totalConstrEtb,
      totalConstrUsd
    };
  }, [c1Data.staffFees]);

  // -------------------------------------------------------------
  // TABLE 3: COMPUTED DLP STAFF BREAKDOWNS & SUB-TOTALS
  // -------------------------------------------------------------
  const dlpSubtotals = useMemo(() => {
    // Filter out Head Office staff from DLP as requested
    const list = (c1Data.dlpStaffFees || []).filter(s => 
      s.category !== 'Head Office' && 
      !s.position?.toLowerCase().includes('project coordinator')
    );
    
    const defaultCats = ['Key Professional', 'Intermediate', 'Support'];
    const set = new Set<string>(defaultCats);
    list.forEach(s => {
      if (s.category) set.add(s.category);
    });

    const cats = Array.from(set);
    const groups = cats.map(cat => {
      const rows = list.filter(s => {
        if (s.category === cat) return true;
        if (!s.category) {
          if (cat === 'Key Professional' && s.no?.startsWith('1.')) return true;
          if (cat === 'Intermediate' && s.no?.startsWith('2.')) return true;
          if (cat === 'Support' && s.no?.startsWith('3.')) return true;
        }
        return false;
      });
      const dlpMm = rows.reduce((s, r) => s + (Number(r.mmDlp) || 0), 0);
      const dlpEtb = rows.reduce((s, r) => s + ((Number(r.mmDlp) || 0) * (Number(r.rateEtb) || 0)), 0);
      const dlpUsd = rows.reduce((s, r) => s + ((Number(r.mmDlp) || 0) * (Number(r.rateUsd) || 0)), 0);

      let label = cat;
      if (cat === 'Key Professional') label = '1. Key Professional Staff (DLP Supervision)';
      else if (cat === 'Intermediate') label = '2. Intermediate Technical Staff';
      else if (cat === 'Support') label = '3. Field & Laboratory Support Personnel';

      return {
        categoryKey: cat,
        label,
        rows,
        dlpMm,
        dlpEtb,
        dlpUsd
      };
    }).filter(g => g.rows.length > 0); // Only keep groups with actual rows for Table 3

    const totalDlpMm = groups.reduce((s, g) => s + g.dlpMm, 0);
    const totalDlpEtb = groups.reduce((s, g) => s + g.dlpEtb, 0);
    const totalDlpUsd = groups.reduce((s, g) => s + (g.dlpUsd || 0), 0);

    return {
      groups,
      totalDlpMm,
      totalDlpEtb,
      totalDlpUsd
    };
  }, [c1Data.dlpStaffFees]);

  // Combined staff totals
  const staffSubtotals = useMemo(() => {
    const totalConstrMm = constructionSubtotals.totalConstrMm;
    const totalDlpMm = dlpSubtotals.totalDlpMm;
    const grandTotalMm = totalConstrMm + totalDlpMm;
    const grandTotalFeesEtb = constructionSubtotals.totalConstrEtb + dlpSubtotals.totalDlpEtb;
    const grandTotalFeesUsd = constructionSubtotals.totalConstrUsd + dlpSubtotals.totalDlpUsd;

    return {
      groups: constructionSubtotals.groups,
      dlpGroups: dlpSubtotals.groups,
      totalConstrMm,
      totalConstrEtb: constructionSubtotals.totalConstrEtb,
      totalConstrUsd: constructionSubtotals.totalConstrUsd,
      totalDlpMm,
      totalDlpEtb: dlpSubtotals.totalDlpEtb,
      totalDlpUsd: dlpSubtotals.totalDlpUsd,
      grandTotalMm,
      grandTotalFeesEtb,
      grandTotalFeesUsd
    };
  }, [constructionSubtotals, dlpSubtotals]);

  // -------------------------------------------------------------
  // COMPUTED REIMBURSABLE EXPENSES TOTAL
  // -------------------------------------------------------------
  const reimbursableTotal = useMemo(() => {
    const list = c1Data.reimbursableList;
    if (list && list.length > 0) {
      return list.reduce((sum, r) => sum + (Number(r.amountEtb) || 0), 0);
    }
    return c1Data.reimbursableTotal ?? c1Data.summary?.reimbursableExpenses ?? 9246789.75;
  }, [c1Data.reimbursableList, c1Data.reimbursableTotal, c1Data.summary?.reimbursableExpenses]);

  const reimbursableTotalUsd = useMemo(() => {
    const list = c1Data.reimbursableList;
    if (list && list.length > 0) {
      return list.reduce((sum, r) => sum + (Number(r.amountUsd) || 0), 0);
    }
    return 0;
  }, [c1Data.reimbursableList]);

  // Real-time synchronization helper to project state with strict validation check
  const syncReimbursableListToProject = (updatedList: ContractReimbursableCondition1[], newTotal: number): boolean => {
    // 1. Validation check across all reimbursable rows
    const invalidRow = updatedList.find(r => 
      (r.rate !== undefined && (isNaN(r.rate) || r.rate < 0)) ||
      (r.contractQty !== undefined && (isNaN(r.contractQty) || r.contractQty < 0)) ||
      (r.rateUsd !== undefined && (isNaN(r.rateUsd) || r.rateUsd < 0)) ||
      (r.amountEtb !== undefined && (isNaN(r.amountEtb) || r.amountEtb < 0)) ||
      !(r.item || r.description)?.trim()
    );

    if (invalidRow) {
      const reason = !(invalidRow.item || invalidRow.description)?.trim()
        ? 'Item description cannot be blank'
        : 'Unit Rate, Contract Quantity, and Amount must be valid non-negative numbers';
      
      setReimbSyncStatus({
        status: 'error',
        message: `Validation Error on Item #${invalidRow.no || '?'}: ${reason}. Sub Total 2 synchronization halted.`,
        invalidRowId: invalidRow.id
      });
      return false;
    }

    if (!onUpdateProject) {
      setReimbSyncStatus({
        status: 'error',
        message: 'Project persistence handler is not connected. Sub Total 2 row synchronization failed.',
        invalidRowId: undefined
      });
      return false;
    }

    try {
      const currentSchedule = consultant.contractAmountSchedule?.condition1 || DEFAULT_CONDITION_1_DATA;
      const updatedCondition1: ContractCondition1Data = {
        ...currentSchedule,
        ...c1Data,
        reimbursableList: updatedList,
        reimbursableTotal: newTotal,
        summary: {
          fees: currentSchedule.summary?.fees ?? 0,
          contingency: currentSchedule.summary?.contingency ?? 0,
          vat: currentSchedule.summary?.vat ?? 0,
          subTotal: currentSchedule.summary?.subTotal ?? 0,
          ...(currentSchedule.summary || {}),
          reimbursableExpenses: newTotal
        }
      };

      onUpdateProject({
        supervisionConsultant: {
          ...consultant,
          contractAmountSchedule: {
            ...consultant.contractAmountSchedule,
            condition1: updatedCondition1
          }
        }
      }, 'contract_amount');

      setReimbSyncStatus({
        status: 'synced',
        message: `Sub Total 2 recalculated (${fmt(newTotal)} ETB) and synchronized with Fee Invoices.`,
        lastRecalculatedAt: new Date().toLocaleTimeString(),
        invalidRowId: undefined
      });
      return true;
    } catch (err: any) {
      setReimbSyncStatus({
        status: 'error',
        message: `Sub Total 2 synchronization failed: ${err?.message || 'Database update error'}`,
        invalidRowId: undefined
      });
      return false;
    }
  };

  const handleUpdateReimbursableItem = (id: string, field: keyof ContractReimbursableCondition1, value: any) => {
    let isRowInvalid = false;
    let rowValidationMsg = '';
    let updatedList: ContractReimbursableCondition1[] = [];
    let newTotal = 0;

    setC1Data(prev => {
      updatedList = (prev.reimbursableList || []).map(r => {
        if (r.id === id) {
          const parsedVal = (field === 'amountEtb' || field === 'amountUsd' || field === 'rate' || field === 'rateUsd' || field === 'contractQty' || field === 'contractAmount') 
            ? (value === '' ? 0 : parseFloat(value)) 
            : value;

          if (typeof parsedVal === 'number' && (isNaN(parsedVal) || parsedVal < 0)) {
            isRowInvalid = true;
            rowValidationMsg = `${String(field)} must be a positive number`;
          }

          const updated: ContractReimbursableCondition1 = {
            ...r,
            [field]: isNaN(parsedVal) ? 0 : parsedVal
          };
          
          if (field === 'item') {
            updated.description = value;
          } else if (field === 'description') {
            updated.item = value;
          }

          if (field === 'rate' || field === 'contractQty') {
            const rate = field === 'rate' ? (parseFloat(value) || 0) : (r.rate || 0);
            const qty = field === 'contractQty' ? (parseFloat(value) || 0) : (r.contractQty || 0);
            updated.amountEtb = Number((rate * qty).toFixed(2));
            updated.contractAmount = updated.amountEtb;
          }
          if (field === 'amountEtb' || field === 'contractAmount') {
            const amt = parseFloat(value) || 0;
            updated.amountEtb = amt;
            updated.contractAmount = amt;
          }
          if (field === 'rateUsd' || field === 'contractQty') {
            const rateUsd = field === 'rateUsd' ? (parseFloat(value) || 0) : (r.rateUsd || 0);
            const qty = field === 'contractQty' ? (parseFloat(value) || 0) : (r.contractQty || 0);
            if (rateUsd > 0) {
              updated.amountUsd = Number((rateUsd * qty).toFixed(2));
            }
          }
          
          return updated;
        }
        return r;
      });

      newTotal = updatedList.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);

      return {
        ...prev,
        reimbursableList: updatedList,
        reimbursableTotal: newTotal
      };
    });

    if (isRowInvalid) {
      setReimbSyncStatus({
        status: 'error',
        message: `Validation Error on Item: ${rowValidationMsg}. Recalculation halted.`,
        invalidRowId: id
      });
    } else {
      setTimeout(() => {
        syncReimbursableListToProject(updatedList, newTotal);
      }, 0);
    }
  };

  const handleAddReimbursableItem = () => {
    const list = c1Data.reimbursableList || [];
    const newNo = String(list.length + 1);
    const newItem: ContractReimbursableCondition1 = {
      id: `reimb_${Date.now()}`,
      no: newNo,
      item: 'New Reimbursable Direct Expense Sub-Item',
      description: 'New Reimbursable Direct Expense Sub-Item',
      basis: 'Actual site expenditure & approved vouchers',
      unit: 'Month',
      rate: 15000,
      contractQty: 12,
      amountEtb: 180000,
      contractAmount: 180000
    };
    let updatedList: ContractReimbursableCondition1[] = [];
    let newTotal = 0;
    setC1Data(prev => {
      updatedList = [...(prev.reimbursableList || []), newItem];
      newTotal = updatedList.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);
      return {
        ...prev,
        reimbursableList: updatedList,
        reimbursableTotal: newTotal
      };
    });
    setTimeout(() => {
      syncReimbursableListToProject(updatedList, newTotal);
    }, 0);
  };

  const handleDeleteReimbursableItem = (id: string) => {
    let updatedList: ContractReimbursableCondition1[] = [];
    let newTotal = 0;
    setC1Data(prev => {
      updatedList = (prev.reimbursableList || []).filter(r => r.id !== id);
      newTotal = updatedList.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);
      return {
        ...prev,
        reimbursableList: updatedList,
        reimbursableTotal: newTotal
      };
    });
    setTimeout(() => {
      syncReimbursableListToProject(updatedList, newTotal);
    }, 0);
  };

  const handleResetToOfficialReimbursables = () => {
    setPendingConfirmAction({
      message: 'Reset Table B back to the standard 10 reimbursable direct operating cost items?',
      confirmLabel: 'Reset Table B',
      onConfirm: () => {
        const officialRows = DEFAULT_CONDITION_1_REIMBURSABLES;
        const newTotal = officialRows.reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);
        setC1Data(prev => ({
          ...prev,
          reimbursableList: officialRows,
          reimbursableTotal: newTotal
        }));
        setTimeout(() => {
          syncReimbursableListToProject(officialRows, newTotal);
        }, 0);
      }
    });
  };

  // -------------------------------------------------------------
  // COMPUTED SUMMARY OF CONTRACT PRICE (TABLE 1 BASELINE)
  // -------------------------------------------------------------
  const summaryPrice = useMemo(() => {
    const feesConstruction = constructionSubtotals.totalConstrEtb;
    const feesConstructionUsd = constructionSubtotals.totalConstrUsd;
    const feesDlp = dlpSubtotals.totalDlpEtb;
    const feesDlpUsd = dlpSubtotals.totalDlpUsd;
    const fees = feesConstruction + feesDlp;
    const feesUsd = feesConstructionUsd + feesDlpUsd;
    const reimb = reimbursableTotal;
    const reimbUsd = reimbursableTotalUsd;
    const directSubTotal = fees + reimb;
    const directSubTotalUsd = feesUsd + reimbUsd;
    const contingencyPct = Number(c1Data.contingencyPct ?? 15);
    const vatPct = Number(c1Data.vatPct ?? 15);

    const contingency = directSubTotal * (contingencyPct / 100);
    const contingencyUsd = directSubTotalUsd * (contingencyPct / 100);
    
    const baseBeforeVat = directSubTotal + contingency;
    const baseBeforeVatUsd = directSubTotalUsd + contingencyUsd;

    const vat = baseBeforeVat * (vatPct / 100);
    const vatUsd = baseBeforeVatUsd * (vatPct / 100);

    const grandTotal = baseBeforeVat + vat;
    const grandTotalUsd = baseBeforeVatUsd + vatUsd;

    // Combined formulas: when USD option is active, sum = (USD * exchangeRate) + ETB; when OFF, sum = ETB only
    const usdMultiplier = isUsdEnabled ? effRate : 0;
    const combinedFeesConstruction = feesConstruction + (feesConstructionUsd * usdMultiplier);
    const combinedFeesDlp = feesDlp + (feesDlpUsd * usdMultiplier);
    const combinedFees = fees + (feesUsd * usdMultiplier);
    const combinedReimb = reimb + (reimbUsd * usdMultiplier);
    const combinedDirectSubTotal = directSubTotal + (directSubTotalUsd * usdMultiplier);
    const combinedContingency = contingency + (contingencyUsd * usdMultiplier);
    const combinedBaseBeforeVat = baseBeforeVat + (baseBeforeVatUsd * usdMultiplier);
    const combinedVat = vat + (vatUsd * usdMultiplier);
    const combinedGrandTotal = grandTotal + (grandTotalUsd * usdMultiplier);

    return {
      feesConstruction,
      feesConstructionUsd,
      combinedFeesConstruction,
      feesDlp,
      feesDlpUsd,
      combinedFeesDlp,
      fees,
      feesUsd,
      combinedFees,
      reimb,
      reimbUsd,
      combinedReimb,
      directSubTotal,
      directSubTotalUsd,
      combinedDirectSubTotal,
      contingencyPct,
      contingency,
      contingencyUsd,
      combinedContingency,
      baseBeforeVat,
      baseBeforeVatUsd,
      combinedBaseBeforeVat,
      vatPct,
      vat,
      vatUsd,
      combinedVat,
      grandTotal,
      grandTotalUsd,
      combinedGrandTotal
    };
  }, [constructionSubtotals, dlpSubtotals, reimbursableTotal, reimbursableTotalUsd, c1Data.contingencyPct, c1Data.vatPct, effRate, isUsdEnabled]);

  const activeSummaryPrice = useMemo(() => {
    return {
      ...summaryPrice,
      isDerivedFromInvoices: false,
      expendedMm: staffSubtotals.grandTotalMm
    };
  }, [summaryPrice, staffSubtotals.grandTotalMm]);

  // -------------------------------------------------------------
  // USD & ETB PAYMENT PROPORTION ANALYSIS (BASELINE VS INVOICED)
  // -------------------------------------------------------------
  const currencyProportionAnalysis = useMemo(() => {
    const rate = isUsdEnabled ? effRate : 0;

    const buildRow = (id: string, label: string, etb: number, rawUsd: number) => {
      const usd = isUsdEnabled ? rawUsd : 0;
      const usdInEtb = usd * rate;
      const combined = etb + usdInEtb;
      const etbPct = combined > 0 ? (etb / combined) * 100 : (etb > 0 ? 100 : 0);
      const usdPct = combined > 0 ? (usdInEtb / combined) * 100 : 0;
      return { id, label, etb, usd, usdInEtb, combined, etbPct, usdPct };
    };

    const componentRows = [
      buildRow('a1', 'A.1 Construction Staff Fees', activeSummaryPrice.feesConstruction, activeSummaryPrice.feesConstructionUsd),
      buildRow('a2', 'A.2 DLP Staff Remuneration', activeSummaryPrice.feesDlp, activeSummaryPrice.feesDlpUsd),
      buildRow('b', 'B. Reimbursable Expenses', activeSummaryPrice.reimb, activeSummaryPrice.reimbUsd),
      buildRow('c', `C. Contingency (${activeSummaryPrice.contingencyPct}%)`, activeSummaryPrice.contingency, activeSummaryPrice.contingencyUsd),
      buildRow('d', `D. VAT (${activeSummaryPrice.vatPct}%)`, activeSummaryPrice.vat, activeSummaryPrice.vatUsd),
      buildRow('e', 'E. Total Contract Price', activeSummaryPrice.grandTotal, activeSummaryPrice.grandTotalUsd)
    ];

    const totalRow = componentRows[componentRows.length - 1];

    const invoices = consultant.invoices || [];
    const invoicedGrossEtb = invoices.reduce(
      (sum, inv) => sum + (Number(inv.grossAmountEtb) || (Number(inv.feesAmountEtb || 0) + Number(inv.reimbursableAmountEtb || 0))),
      0
    );
    const invoicedGrossUsd = isUsdEnabled
      ? invoices.reduce((sum, inv) => sum + (Number(inv.grossAmountUsd) || 0), 0)
      : 0;

    const paidInvoices = invoices.filter(inv => inv.status === 'Paid');
    const paidNetEtb = paidInvoices.reduce((sum, inv) => sum + (Number(inv.netAmountEtb) || 0), 0);
    const paidNetUsd = isUsdEnabled
      ? paidInvoices.reduce((sum, inv) => sum + (Number(inv.netAmountUsd || inv.foreignCurrencyAmount) || 0), 0)
      : 0;

    const invoicedRow = buildRow('inv', 'Actual Invoiced (Gross)', invoicedGrossEtb, invoicedGrossUsd);
    const paidRow = buildRow('paid', 'Actual Paid (Net)', paidNetEtb, paidNetUsd);
    const remainingEtb = Math.max(0, totalRow.etb - invoicedGrossEtb);
    const remainingUsd = Math.max(0, totalRow.usd - invoicedGrossUsd);
    const remainingRow = buildRow('rem', 'Remaining Contract Balance', remainingEtb, remainingUsd);

    const utilizationPct = totalRow.combined > 0 ? (invoicedRow.combined / totalRow.combined) * 100 : 0;
    const proportionDriftPp = invoicedRow.combined > 0 ? (invoicedRow.usdPct - totalRow.usdPct) : 0;

    return {
      componentRows,
      totalRow,
      invoicedRow,
      paidRow,
      remainingRow,
      utilizationPct,
      proportionDriftPp,
      invoiceCount: invoices.length
    };
  }, [activeSummaryPrice, consultant.invoices, effRate, isUsdEnabled]);

  // -------------------------------------------------------------
  // TABLE 2 (CONSTRUCTION) ROW EDITING
  // -------------------------------------------------------------
  const handleUpdateConstructionStaffRow = (id: string, field: keyof ContractStaffRateCondition1, value: any) => {
    setC1Data(prev => {
      const updatedConstruction = (prev.staffFees || []).map(row => {
        if (row.id === id) {
          const newRow = { ...row, [field]: value };
          if (field === 'mmConstr' || field === 'rateEtb') {
            const mm = field === 'mmConstr' ? (Number(value) || 0) : (Number(row.mmConstr) || 0);
            const rate = field === 'rateEtb' ? (Number(value) || 0) : (Number(row.rateEtb) || 0);
            newRow.totalMm = mm;
            newRow.totalEtb = mm * rate;
          }
          if (field === 'mmConstr' || field === 'rateUsd') {
            const mm = field === 'mmConstr' ? (Number(value) || 0) : (Number(row.mmConstr) || 0);
            const rateUsd = field === 'rateUsd' ? (Number(value) || 0) : (Number(row.rateUsd) || 0);
            newRow.totalUsd = mm * rateUsd;
          }
          return newRow;
        }
        return row;
      });

      return { ...prev, staffFees: updatedConstruction };
    });
  };

  const handleDeleteConstructionStaffRow = (id: string, positionName: string) => {
    setPendingConfirmAction({
      message: `Remove "${positionName}" from Construction Staff Remuneration (Table 2)?`,
      confirmLabel: 'Remove Row',
      onConfirm: () => {
        setC1Data(prev => ({
          ...prev,
          staffFees: (prev.staffFees || []).filter(row => row.id !== id)
        }));
      }
    });
  };

  // -------------------------------------------------------------
  // TABLE 3 (DLP) ROW EDITING
  // -------------------------------------------------------------
  const handleUpdateDlpStaffRow = (id: string, field: keyof ContractStaffRateCondition1, value: any) => {
    setC1Data(prev => {
      const updatedDlp = (prev.dlpStaffFees || []).map(row => {
        if (row.id === id) {
          const newRow = { ...row, [field]: value };
          if (field === 'mmDlp' || field === 'rateEtb') {
            const mm = field === 'mmDlp' ? (Number(value) || 0) : (Number(row.mmDlp) || 0);
            const rate = field === 'rateEtb' ? (Number(value) || 0) : (Number(row.rateEtb) || 0);
            newRow.totalMm = mm;
            newRow.totalEtb = mm * rate;
          }
          if (field === 'mmDlp' || field === 'rateUsd') {
            const mm = field === 'mmDlp' ? (Number(value) || 0) : (Number(row.mmDlp) || 0);
            const rateUsd = field === 'rateUsd' ? (Number(value) || 0) : (Number(row.rateUsd) || 0);
            newRow.totalUsd = mm * rateUsd;
          }
          return newRow;
        }
        return row;
      });

      return { ...prev, dlpStaffFees: updatedDlp };
    });
  };

  const handleDeleteDlpStaffRow = (id: string, positionName: string) => {
    setPendingConfirmAction({
      message: `Remove "${positionName}" from DLP Staff Remuneration (Table 3)?`,
      confirmLabel: 'Remove Row',
      onConfirm: () => {
        setC1Data(prev => ({
          ...prev,
          dlpStaffFees: (prev.dlpStaffFees || []).filter(row => row.id !== id)
        }));
      }
    });
  };

  const handleAddStaffRowSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffPosition.trim()) return;

    const rateNum = Number(newStaffRateEtb);
    const rateUsdNum = Number(newStaffRateUsd) || 0;
    const categoryName = addMode === 'subtable' ? (newSubTableTitle.trim() || 'Custom Sub-Table') : newStaffCategory;

    if (addStaffTargetTable === 'construction') {
      const constrNum = Number(newStaffMmConstr);
      if (isNaN(constrNum) || constrNum < 0 || isNaN(rateNum) || rateNum < 0) {
        setSaveValidationWarning('Construction Man-Months and Rate (ETB) must be valid non-negative numbers.');
        return;
      }
      const newRow: ContractStaffRateCondition1 = {
        id: `c1_constr_${Date.now()}`,
        no: newStaffNo.trim() || (addMode === 'subtable' ? '5.1' : '1.X'),
        position: newStaffPosition.trim(),
        name: newStaffName.trim() || 'To be nominated',
        category: categoryName,
        mmConstr: constrNum,
        mmDlp: 0,
        totalMm: constrNum,
        rateEtb: rateNum,
        rateUsd: rateUsdNum,
        totalEtb: constrNum * rateNum,
        totalUsd: constrNum * rateUsdNum
      };

      setC1Data(prev => ({
        ...prev,
        staffFees: [...(prev.staffFees || []), newRow]
      }));
    } else {
      const dlpNum = Number(newStaffMmDlp);
      if (isNaN(dlpNum) || dlpNum < 0 || isNaN(rateNum) || rateNum < 0) {
        setSaveValidationWarning('DLP Man-Months and Rate (ETB) must be valid non-negative numbers.');
        return;
      }
      const newRow: ContractStaffRateCondition1 = {
        id: `c1_dlp_${Date.now()}`,
        no: newStaffNo.trim() || (addMode === 'subtable' ? '5.1' : '1.X'),
        position: newStaffPosition.trim(),
        name: newStaffName.trim() || 'To be nominated',
        category: categoryName,
        mmConstr: 0,
        mmDlp: dlpNum,
        totalMm: dlpNum,
        rateEtb: rateNum,
        rateUsd: rateUsdNum,
        totalEtb: dlpNum * rateNum,
        totalUsd: dlpNum * rateUsdNum
      };

      setC1Data(prev => ({
        ...prev,
        dlpStaffFees: [...(prev.dlpStaffFees || []), newRow]
      }));
    }

    setIsAddStaffOpen(false);
    setAddMode('staff');
    setNewSubTableTitle('');
    setNewStaffPosition('');
    setNewStaffNo('');
    setNewStaffName('To be nominated');
  };

  // -------------------------------------------------------------
  // SAVE & LINK WITH INVOICE TABLES
  // -------------------------------------------------------------
  const handleSaveAndSyncContract = () => {
    if (!onUpdateProject) return;

    if (isUsdEnabled && (!effRate || effRate <= 0 || isNaN(effRate))) {
      setSaveValidationWarning('Dual-Currency option is active, but the USD Exchange Rate is empty or zero. Specify a valid USD exchange rate before saving.');
      return;
    }
    setSaveValidationWarning(null);

    const currentPersonnel: ConsultantPersonnel[] = consultant.personnel || [];

    const rateMapByPosition: Record<string, number> = {};
    const rateMapByName: Record<string, number> = {};
    const mmMapByPosition: Record<string, number> = {};

    (c1Data.staffFees || []).forEach(s => {
      const posKey = (s.position || '').toLowerCase().trim();
      const nameKey = (s.name || '').toLowerCase().trim();
      if (s.rateEtb) {
        rateMapByPosition[posKey] = s.rateEtb;
        mmMapByPosition[posKey] = s.totalMm;
        if (s.name && s.name !== 'To be nominated' && s.name !== 'TBN') {
          rateMapByName[nameKey] = s.rateEtb;
        }
      }
    });

    const updatedPersonnel = currentPersonnel.map(p => {
      const pName = (p.name || '').toLowerCase().trim();
      const pPos = (p.position || '').toLowerCase().trim();
      const matchedRate = rateMapByName[pName] ?? rateMapByPosition[pPos];
      const matchedMm = mmMapByPosition[pPos];

      return {
        ...p,
        monthlyBillingRate: matchedRate !== undefined ? matchedRate : p.monthlyBillingRate,
        manMonthsAllocated: matchedMm !== undefined ? matchedMm : p.manMonthsAllocated
      };
    });

    const updatedConsultant: SupervisionConsultantInfo = {
      ...consultant,
      enableUsdPayments: isUsdEnabled,
      originalFeeEtb: summaryPrice.grandTotal,
      revisedFeeEtb: summaryPrice.grandTotal,
      originalFeeUsd: summaryPrice.grandTotalUsd || consultant.originalFeeUsd || 0,
      revisedFeeUsd: summaryPrice.grandTotalUsd || consultant.revisedFeeUsd || 0,
      exchangeRate: effRate,
      personnel: updatedPersonnel,
      contractAmountSchedule: {
        ...consultant.contractAmountSchedule,
        condition1: {
          ...c1Data,
          totalManMonths: staffSubtotals.grandTotalMm,
          feesTimeBased: summaryPrice.fees,
          reimbursableTotal: summaryPrice.reimb,
          summary: {
            fees: summaryPrice.fees,
            feesUsd: summaryPrice.feesUsd,
            feesConstruction: summaryPrice.feesConstruction,
            feesConstructionUsd: summaryPrice.feesConstructionUsd,
            feesDlp: summaryPrice.feesDlp,
            feesDlpUsd: summaryPrice.feesDlpUsd,
            reimbursableExpenses: summaryPrice.reimb,
            reimbursableUsd: summaryPrice.reimbUsd,
            contingency: summaryPrice.contingency,
            contingencyUsd: summaryPrice.contingencyUsd,
            vat: summaryPrice.vat,
            vatUsd: summaryPrice.vatUsd,
            subTotal: summaryPrice.grandTotal,
            subTotalUsd: summaryPrice.grandTotalUsd
          },
          staffFees: c1Data.staffFees,
          dlpStaffFees: c1Data.dlpStaffFees
        }
      }
    };

    onUpdateProject({ 
      supervisionConsultant: updatedConsultant,
      enableUsdPayments: isUsdEnabled
    }, 'contract_amount');

    setSaveSuccessMessage('Contract tables successfully saved! Figures are linked directly with the Monthly Invoice Calculation Table.');
    setTimeout(() => setSaveSuccessMessage(null), 5000);
  };

  const handleApplySplits = (
    updatedStaff: ContractStaffRateCondition1[],
    updatedReimbursables: ContractReimbursableCondition1[],
    newExchangeRate: number,
    advancedSplitMode?: boolean
  ) => {
    const newReimbTotalEtb = updatedReimbursables.reduce((s, r) => s + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);
    const newStaffFeesEtb = updatedStaff.reduce((s, r) => s + (Number(r.totalEtb) || 0), 0);
    const newStaffFeesUsd = updatedStaff.reduce((s, r) => s + (Number(r.totalUsd) || 0), 0);
    const newReimbTotalUsd = updatedReimbursables.reduce((s, r) => s + (Number(r.amountUsd) || 0), 0);

    const dlpFeesEtb = dlpSubtotals.totalDlpEtb;
    const dlpFeesUsd = dlpSubtotals.totalDlpUsd;
    const totalFeesEtb = newStaffFeesEtb + dlpFeesEtb;
    const totalFeesUsd = newStaffFeesUsd + dlpFeesUsd;

    const directEtb = totalFeesEtb + newReimbTotalEtb;
    const directUsd = totalFeesUsd + newReimbTotalUsd;
    const contPct = Number(c1Data.contingencyPct ?? 15);
    const vatPct = Number(c1Data.vatPct ?? 15);
    const contEtb = directEtb * (contPct / 100);
    const contUsd = directUsd * (contPct / 100);
    const vatEtb = (directEtb + contEtb) * (vatPct / 100);
    const vatUsd = (directUsd + contUsd) * (vatPct / 100);
    const grandEtb = directEtb + contEtb + vatEtb;
    const grandUsd = directUsd + contUsd + vatUsd;

    const updatedC1: ContractCondition1Data = {
      ...c1Data,
      staffFees: updatedStaff,
      reimbursableList: updatedReimbursables,
      reimbursableTotal: newReimbTotalEtb,
      feesTimeBased: totalFeesEtb,
      summary: {
        fees: totalFeesEtb,
        feesUsd: totalFeesUsd,
        feesConstruction: newStaffFeesEtb,
        feesConstructionUsd: newStaffFeesUsd,
        feesDlp: dlpFeesEtb,
        feesDlpUsd: dlpFeesUsd,
        reimbursableExpenses: newReimbTotalEtb,
        reimbursableUsd: newReimbTotalUsd,
        contingency: contEtb,
        contingencyUsd: contUsd,
        vat: vatEtb,
        vatUsd: vatUsd,
        subTotal: grandEtb,
        subTotalUsd: grandUsd
      },
      currencySplitSettings: {
        enabled: true,
        exchangeRate: newExchangeRate,
        lastAppliedAt: new Date().toISOString()
      }
    };

    setC1Data(updatedC1);
    setInternalUsdEnabled(true);

    if (onUpdateProject) {
      const updatedConsultant: SupervisionConsultantInfo = {
        ...consultant,
        enableUsdPayments: true,
        advancedSplitMode: advancedSplitMode !== undefined ? advancedSplitMode : consultant.advancedSplitMode,
        exchangeRate: newExchangeRate,
        originalFeeEtb: grandEtb,
        revisedFeeEtb: grandEtb,
        originalFeeUsd: grandUsd,
        revisedFeeUsd: grandUsd,
        contractAmountSchedule: {
          ...consultant.contractAmountSchedule,
          condition1: updatedC1
        }
      };

      onUpdateProject({
        supervisionConsultant: updatedConsultant,
        enableUsdPayments: true,
        usdExchangeRate: newExchangeRate
      }, 'currency_split');
    }

    setIsSplitSettingsOpen(false);
    setActiveTableTab('summary');
    setSaveSuccessMessage('USD / ETB currency split settings applied and synced with contract totals.');
    setTimeout(() => setSaveSuccessMessage(null), 5000);
  };

  const fmt = (val: number | undefined, decimals = 2): string => {
    if (val === undefined || isNaN(val)) return '0.00';
    return Number(val).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Compact Contract Remuneration Control Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div
            className={`p-2 rounded-lg shrink-0 ${
              isLocked
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {isLocked ? 'Contract Data Validated & Locked' : 'Contract Data Entry & Remuneration'}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {isLocked
                ? `Frozen by ${c1Data.validatedBy || 'Directorate Admin'}. Only Master Admin can revert.`
                : isUsdEnabled
                  ? `Dual-currency formula active: Total = (USD × ${effRate.toFixed(2)}) + ETB`
                  : 'Local currency mode: ETB-only contract totals'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleUsdFilter}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border whitespace-nowrap ${
              isUsdEnabled
                ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600'
                : 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
            }`}
            title="Toggle foreign currency (USD) invoicing and dual-currency totals"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>{isUsdEnabled ? 'USD Option: ON' : 'USD Option: OFF'}</span>
          </button>

          {isUsdEnabled && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <span className="text-slate-500 font-medium whitespace-nowrap">1 USD =</span>
              <input
                type="number"
                step="0.01"
                disabled={effectiveReadonly}
                value={rateInput}
                onChange={(e) => setRateInput(parseFloat(e.target.value) || 0)}
                className="w-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <span className="text-slate-500 font-mono">ETB</span>
              {!effectiveReadonly && (
                <button
                  type="button"
                  onClick={() => {
                    if (rateInput <= 0) return;
                    if (onSaveExchangeRate) {
                      onSaveExchangeRate(rateInput);
                    } else if (onUpdateProject) {
                      onUpdateProject({
                        usdExchangeRate: rateInput,
                        supervisionConsultant: {
                          ...consultant,
                          exchangeRate: rateInput
                        }
                      }, `Updated operational exchange rate to 1 USD = ${rateInput.toFixed(2)} ETB`);
                    }
                  }}
                  className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap"
                >
                  Apply
                </button>
              )}
            </div>
          )}

          {canLockContract && (
            <button
              type="button"
              onClick={handleToggleLockContract}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 border cursor-pointer whitespace-nowrap ${
                isLocked
                  ? (isMasterAdmin
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-300 dark:border-slate-700 cursor-not-allowed')
                  : 'bg-amber-600 hover:bg-amber-700 text-white border-amber-600'
              }`}
            >
              {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>
                {isLocked
                  ? (isMasterAdmin ? 'Unlock Validation' : 'Locked')
                  : 'Validate & Lock'}
              </span>
            </button>
          )}

          {isLocked && onNavigateToHistory && (
            <button
              type="button"
              onClick={onNavigateToHistory}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Assign Continuation</span>
            </button>
          )}

          {!effectiveReadonly && (
            <button
              type="button"
              onClick={handleSaveAndSyncContract}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save & Sync Schedule</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Validation & Lock Justification Prompts (replaces browser dialogs) */}
      {isLockDialogOpen && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl space-y-3 text-xs">
          <div className="font-semibold text-amber-900 dark:text-amber-200">
            Official Contract Validation & Lock
          </div>
          <p className="text-amber-800 dark:text-amber-300">
            Locking freezes all remuneration schedules and reimbursables. Only Master Admin can revert. Enter audit justification below:
          </p>
          <input
            type="text"
            value={lockJustificationInput}
            onChange={(e) => setLockJustificationInput(e.target.value)}
            className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsLockDialogOpen(false)}
              className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmLockContract}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
            >
              Confirm & Lock Contract
            </button>
          </div>
        </div>
      )}

      {pendingConfirmAction && (
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <span className="font-medium text-slate-800 dark:text-slate-200">{pendingConfirmAction.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingConfirmAction(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                pendingConfirmAction.onConfirm();
                setPendingConfirmAction(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
            >
              {pendingConfirmAction.confirmLabel}
            </button>
          </div>
        </div>
      )}

      {saveSuccessMessage && (
        <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      {saveValidationWarning && (
        <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-xl text-amber-900 dark:text-amber-200 text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{saveValidationWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveValidationWarning(null)}
            className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-white font-semibold text-xs px-2 py-0.5 rounded hover:bg-amber-200/40 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {isUsdEnabled && (!effRate || effRate <= 0 || isNaN(effRate)) && !saveValidationWarning && (
        <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl text-amber-900 dark:text-amber-200 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            USD Option is active, but the exchange rate is zero. Set a valid rate (e.g., 125.00 ETB) to compute combined contract totals.
          </span>
        </div>
      )}

      {/* Compact 4-Metric Hairline Strip */}
      <div className="bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-700">
          <div className="pb-3 sm:pb-0 sm:pr-4">
            <span className="text-[11px] font-medium text-slate-500 block">
              Total Contract Price (E) {isUsdEnabled ? '[ETB + USD×Rate]' : '[ETB]'}
            </span>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {fmt(isUsdEnabled ? activeSummaryPrice.combinedGrandTotal : activeSummaryPrice.grandTotal)} ETB
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {isUsdEnabled
                ? `${currencyProportionAnalysis.totalRow.etbPct.toFixed(1)}% ETB · ${currencyProportionAnalysis.totalRow.usdPct.toFixed(1)}% USD`
                : '100.0% Local Currency (ETB)'}
            </div>
          </div>

          <div className="py-3 sm:py-0 sm:px-4">
            <span className="text-[11px] font-medium text-slate-500 block">Staff Remuneration (A.1 + A.2)</span>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {fmt(isUsdEnabled ? activeSummaryPrice.combinedFees : activeSummaryPrice.fees)} ETB
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {fmt(activeSummaryPrice.expendedMm, 1)} MM ({fmt(staffSubtotals.totalConstrMm, 1)} Constr · {fmt(staffSubtotals.totalDlpMm, 1)} DLP)
            </div>
          </div>

          <div className="py-3 sm:py-0 sm:px-4">
            <span className="text-[11px] font-medium text-slate-500 block">Reimbursables, Cont. & VAT (B+C+D)</span>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {fmt(
                (isUsdEnabled ? activeSummaryPrice.combinedReimb : activeSummaryPrice.reimb) +
                (isUsdEnabled ? activeSummaryPrice.combinedContingency : activeSummaryPrice.contingency) +
                (isUsdEnabled ? activeSummaryPrice.combinedVat : activeSummaryPrice.vat)
              )} ETB
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              Reimb: {fmt(isUsdEnabled ? activeSummaryPrice.combinedReimb : activeSummaryPrice.reimb)} · Cont {c1Data.contingencyPct ?? 10}% · VAT {c1Data.vatPct ?? 15}%
            </div>
          </div>

          <div className="pt-3 sm:pt-0 sm:pl-4">
            <span className="text-[11px] font-medium text-slate-500 block">Actual Invoiced vs Balance</span>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {fmt(currencyProportionAnalysis.invoicedRow.combined)} ETB
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
              {currencyProportionAnalysis.utilizationPct.toFixed(1)}% utilized · Rem: {fmt(currencyProportionAnalysis.remainingRow.combined)}
            </div>
          </div>
        </div>

        {/* Numeric Currency Mix Summary */}
        <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Contracted Currency Mix:</span>
            <span className="text-slate-600 dark:text-slate-300 font-mono tabular-nums text-[11px]">
              ETB {currencyProportionAnalysis.totalRow.etbPct.toFixed(1)}% ({fmt(currencyProportionAnalysis.totalRow.etb)} ETB)
            </span>
            {isUsdEnabled && (
              <span className="text-slate-600 dark:text-slate-300 font-mono tabular-nums text-[11px]">
                USD {currencyProportionAnalysis.totalRow.usdPct.toFixed(1)}% (${fmt(currencyProportionAnalysis.totalRow.usd)} = {fmt(currencyProportionAnalysis.totalRow.usdInEtb)} ETB)
              </span>
            )}
          </div>
          {currencyProportionAnalysis.invoiceCount > 0 && isUsdEnabled && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              Invoiced Mix: {currencyProportionAnalysis.invoicedRow.etbPct.toFixed(1)}% ETB / {currencyProportionAnalysis.invoicedRow.usdPct.toFixed(1)}% USD (
              {currencyProportionAnalysis.proportionDriftPp >= 0 ? '+' : ''}
              {currencyProportionAnalysis.proportionDriftPp.toFixed(1)} pp USD drift)
            </span>
          )}
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
        <div className="flex flex-wrap items-center gap-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTableTab('summary')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
              activeTableTab === 'summary'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Summary & Proportions
          </button>

          <button
            type="button"
            onClick={() => setActiveTableTab('construction')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
              activeTableTab === 'construction'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Table 2: Construction Fees
          </button>

          <button
            type="button"
            onClick={() => setActiveTableTab('reimbursable')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
              activeTableTab === 'reimbursable'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Table B: Reimbursables
          </button>

          <button
            type="button"
            onClick={() => setActiveTableTab('dlp')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
              activeTableTab === 'dlp'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Table 3: DLP Fees
          </button>

          <button
            type="button"
            onClick={() => setActiveTableTab('all')}
            className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              activeTableTab === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>All Tables</span>
          </button>

          {(hasUsdOption || isUsdEnabled) && (
            <button
              type="button"
              onClick={() => {
                setActiveTableTab('currency_split');
                setIsSplitSettingsOpen(true);
              }}
              className={`px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTableTab === 'currency_split' || isSplitSettingsOpen
                  ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                  : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>USD/ETB Split Settings</span>
            </button>
          )}
        </div>

        {onNavigateToInvoices && (
          <button
            type="button"
            onClick={onNavigateToInvoices}
            className="px-3 py-1.5 text-blue-700 dark:text-blue-300 hover:underline rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Fee Invoices</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* USD / ETB CURRENCY SPLIT SETTINGS PANEL */}
      {(activeTableTab === 'currency_split' || isSplitSettingsOpen) && (
        <ContractCurrencySplitSettingsPanel
          staffFees={c1Data.staffFees || []}
          dlpStaffFees={c1Data.dlpStaffFees || []}
          reimbursableList={c1Data.reimbursableList || []}
          contingencyPct={Number(c1Data.contingencyPct ?? 15)}
          vatPct={Number(c1Data.vatPct ?? 15)}
          initialExchangeRate={effRate}
          initialAdvancedSplitMode={Boolean(consultant.advancedSplitMode)}
          isReadonly={effectiveReadonly}
          onApplySplits={handleApplySplits}
          onClose={() => {
            setIsSplitSettingsOpen(false);
            if (activeTableTab === 'currency_split') setActiveTableTab('summary');
          }}
        />
      )}

      {/* TABLE 1 — SUMMARY OF CONTRACT PRICE */}
      {(activeTableTab === 'all' || activeTableTab === 'summary') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Table 1 — Summary of Contract Price {isUsdEnabled ? '(ETB + USD Combined)' : '(ETB)'}
              </h4>
              <p className="text-xs text-slate-500">
                Mirrors Monthly Invoice Table 5 · {isUsdEnabled ? `1 USD = ${effRate.toFixed(2)} ETB` : 'Local currency only'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-100/75 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <th className="p-3.5 text-left font-bold w-16">Item</th>
                  <th className="p-3.5 text-left font-bold">Description & Breakdown</th>
                  <th className="p-3.5 text-right font-bold w-48 text-emerald-800 dark:text-emerald-300">Amount (ETB)</th>
                  {isUsdEnabled && (
                    <>
                      <th className="p-3.5 text-right font-bold w-44 text-purple-700 dark:text-purple-300">Amount (USD)</th>
                      <th className="p-3.5 text-right font-bold w-56 text-slate-900 dark:text-white">
                        Combined Total (ETB + USD×{effRate.toFixed(2)})
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200 font-mono">
                {/* Item A Header */}
                <tr className="bg-slate-50/70 dark:bg-slate-800/40">
                  <td className="p-3 font-bold text-slate-900 dark:text-white">A.</td>
                  <td className="p-3 font-sans font-bold text-slate-900 dark:text-white" colSpan={isUsdEnabled ? 4 : 2}>
                    Professional Staff Remuneration (Time-Based)
                  </td>
                </tr>

                {/* Item A.1: Construction Staff */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="py-2.5 px-3.5 pl-6 text-slate-500 font-bold">A.1</td>
                  <td className="py-2.5 px-3.5 pl-6 font-sans text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Construction Supervisory Personnel Remuneration (Table 2)</span>
                    <span className="text-xs text-slate-400 font-mono">
                      ({fmt(staffSubtotals.totalConstrMm, 1)} MM Planned)
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                    {fmt(activeSummaryPrice.feesConstruction)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2.5 px-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.feesConstructionUsd)} USD
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedFeesConstruction)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Item A.2: DLP Staff */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="py-2.5 px-3.5 pl-6 text-slate-500 font-bold">A.2</td>
                  <td className="py-2.5 px-3.5 pl-6 font-sans text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Defect Liability Period (DLP) Personnel Remuneration (Table 3)</span>
                    <span className="text-xs text-slate-400 font-mono">
                      ({fmt(staffSubtotals.totalDlpMm, 1)} MM Planned)
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-bold text-indigo-600 dark:text-indigo-400">
                    {fmt(activeSummaryPrice.feesDlp)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2.5 px-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.feesDlpUsd)} USD
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedFeesDlp)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Subtotal A */}
                <tr className="bg-slate-100/60 dark:bg-slate-800/60 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <td className="py-2.5 px-3.5 font-bold text-slate-700 dark:text-slate-300">Sub-Total A</td>
                  <td className="py-2.5 px-3.5 font-sans text-slate-800 dark:text-slate-200">
                    Total Professional Staff Fees (A.1 + A.2)
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                    {fmt(activeSummaryPrice.fees)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2.5 px-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.feesUsd)} USD
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedFees)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Item B: Reimbursable Direct Operating Expenses */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="py-2.5 px-3.5 pl-6 text-slate-500 font-bold">B.</td>
                  <td className="py-2.5 px-3.5 pl-6 font-sans text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Reimbursable Direct Operating Expenses (Table B)</span>
                    <span className="text-xs text-slate-400 font-mono">
                      ({(c1Data.reimbursableList || []).length} approved sub-items)
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-bold text-amber-600 dark:text-amber-400">
                    {fmt(activeSummaryPrice.reimb)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2.5 px-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.reimbUsd)} USD
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedReimb)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Direct Subtotal (A + B) */}
                <tr className="bg-slate-100/80 dark:bg-slate-800/80 font-bold border-b border-slate-300 dark:border-slate-700">
                  <td className="py-2.5 px-3.5"></td>
                  <td className="py-2.5 px-3.5 uppercase font-sans text-xs text-slate-700 dark:text-slate-300">
                    Sub-Total Direct Services & Expenses (A + B)
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                    {fmt(activeSummaryPrice.directSubTotal)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2.5 px-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.directSubTotalUsd)} USD
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedDirectSubTotal)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Item C: Contingency */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="p-3.5 font-bold text-slate-900 dark:text-white">C.</td>
                  <td className="p-3.5 font-sans font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>Contingency Provision (</span>
                    <input
                      type="number"
                      step="any"
                      disabled={isReadonly}
                      value={c1Data.contingencyPct ?? 15}
                      onChange={(e) => {
                        const newPct = parseFloat(e.target.value) || 0;
                        setC1Data(prev => ({ ...prev, contingencyPct: newPct }));
                        if (typeof window !== 'undefined') {
                          try {
                            localStorage.setItem(`era_contract_contingency_${project.id}`, String(newPct));
                          } catch (err) {}
                        }
                        if (onUpdateProject) {
                          onUpdateProject({
                            supervisionConsultant: {
                              ...consultant,
                              contractAmountSchedule: {
                                ...consultant.contractAmountSchedule,
                                condition1: {
                                  ...(consultant.contractAmountSchedule?.condition1 || c1Data),
                                  contingencyPct: newPct
                                }
                              }
                            }
                          }, 'contract_contingency');
                        }
                      }}
                      className="w-14 text-center font-mono font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <span>% of A+B)</span>
                  </td>
                  <td className="p-3.5 text-right font-bold text-amber-600 dark:text-amber-400">
                    {fmt(activeSummaryPrice.contingency)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="p-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.contingencyUsd)} USD
                      </td>
                      <td className="p-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedContingency)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Base before VAT */}
                <tr className="bg-slate-50/50 dark:bg-slate-800/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <td className="py-2 px-3.5"></td>
                  <td className="py-2 px-3.5 font-sans">
                    Base Amount Before VAT (A + B + C)
                  </td>
                  <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                    {fmt(activeSummaryPrice.baseBeforeVat)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="py-2 px-3.5 text-right font-mono font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.baseBeforeVatUsd)} USD
                      </td>
                      <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedBaseBeforeVat)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Item D: VAT */}
                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="p-3.5 font-bold text-slate-900 dark:text-white">D.</td>
                  <td className="p-3.5 font-sans font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>Value Added Tax (</span>
                    <input
                      type="number"
                      step="any"
                      disabled={isReadonly}
                      value={c1Data.vatPct ?? 15}
                      onChange={(e) => setC1Data(prev => ({ ...prev, vatPct: parseFloat(e.target.value) || 0 }))}
                      className="w-12 text-center font-mono font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 outline-none"
                    />
                    <span>% VAT on A+B+C)</span>
                  </td>
                  <td className="p-3.5 text-right font-bold text-indigo-600 dark:text-indigo-400">
                    {fmt(activeSummaryPrice.vat)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="p-3.5 text-right font-bold text-purple-700 dark:text-purple-300">
                        ${fmt(activeSummaryPrice.vatUsd)} USD
                      </td>
                      <td className="p-3.5 text-right font-bold text-slate-900 dark:text-white">
                        {fmt(activeSummaryPrice.combinedVat)} ETB
                      </td>
                    </>
                  )}
                </tr>

                {/* Item E: Total */}
                <tr className="bg-emerald-50/75 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-bold border-t-2 border-emerald-300 dark:border-emerald-700">
                  <td className="p-3.5 text-base">E.</td>
                  <td className="p-3.5 font-sans text-base">
                    Sub-total (Total Planned Contract Price)
                  </td>
                  <td className="p-3.5 text-right text-base text-emerald-700 dark:text-emerald-300 font-black font-mono">
                    {fmt(activeSummaryPrice.grandTotal)} ETB
                  </td>
                  {isUsdEnabled && (
                    <>
                      <td className="p-3.5 text-right text-base text-purple-700 dark:text-purple-300 font-black font-mono">
                        ${fmt(activeSummaryPrice.grandTotalUsd)} USD
                      </td>
                      <td className="p-3.5 text-right text-base text-slate-900 dark:text-white font-black font-mono">
                        <div>{fmt(activeSummaryPrice.combinedGrandTotal)} ETB</div>
                        <div className="text-[10px] font-sans font-semibold text-purple-700 dark:text-purple-300">
                          (USD × {effRate.toFixed(2)}) + ETB
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USD & ETB PAYMENT PROPORTION ANALYSIS */}
      {(activeTableTab === 'all' || activeTableTab === 'summary') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  USD & ETB Payment Proportion Analysis
                </h4>
                <p className="text-xs text-slate-500">
                  Component-level currency weighting and invoiced vs. contracted share
                </p>
              </div>
            </div>
            {!isUsdEnabled && (
              <span className="text-xs font-medium text-slate-500">
                ETB-only mode (100% ETB · 0% USD)
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100/75 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-4 text-left font-semibold">Cost Component / Execution Stage</th>
                  <th className="py-2.5 px-3 text-right font-semibold">ETB Amount</th>
                  {isUsdEnabled && (
                    <>
                      <th className="py-2.5 px-3 text-right font-semibold text-indigo-700 dark:text-indigo-300">USD Amount</th>
                      <th className="py-2.5 px-3 text-right font-semibold">USD Eqv. (ETB)</th>
                    </>
                  )}
                  <th className="py-2.5 px-3 text-right font-semibold">Combined Total (ETB)</th>
                  <th className="py-2.5 px-3 text-right font-semibold w-20">ETB %</th>
                  <th className="py-2.5 px-4 text-right font-semibold w-20">USD %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {currencyProportionAnalysis.componentRows.map((row) => {
                  const isTotal = row.id === 'e';
                  return (
                    <tr
                      key={row.id}
                      className={
                        isTotal
                          ? 'bg-slate-50 dark:bg-slate-800/80 font-bold border-t border-slate-300 dark:border-slate-700'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-white">{row.label}</td>
                      <td className="py-2.5 px-3 text-right">{fmt(row.etb)}</td>
                      {isUsdEnabled && (
                        <>
                          <td className="py-2.5 px-3 text-right text-indigo-700 dark:text-indigo-300">${fmt(row.usd)}</td>
                          <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">{fmt(row.usdInEtb)}</td>
                        </>
                      )}
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-white">{fmt(row.combined)}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">{row.etbPct.toFixed(1)}%</td>
                      <td className="py-2.5 px-4 text-right text-indigo-700 dark:text-indigo-300">{row.usdPct.toFixed(1)}%</td>
                    </tr>
                  );
                })}

                {[currencyProportionAnalysis.invoicedRow, currencyProportionAnalysis.paidRow, currencyProportionAnalysis.remainingRow].map((row, idx) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                      idx === 0 ? 'border-t-2 border-slate-300 dark:border-slate-700' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-sans font-semibold text-slate-800 dark:text-slate-200">{row.label}</td>
                    <td className="py-2.5 px-3 text-right">{fmt(row.etb)}</td>
                    {isUsdEnabled && (
                      <>
                        <td className="py-2.5 px-3 text-right text-indigo-700 dark:text-indigo-300">${fmt(row.usd)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">{fmt(row.usdInEtb)}</td>
                      </>
                    )}
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-white">{fmt(row.combined)}</td>
                    <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">{row.etbPct.toFixed(1)}%</td>
                    <td className="py-2.5 px-4 text-right text-indigo-700 dark:text-indigo-300">{row.usdPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TABLE 2 — CONSTRUCTION STAFF REMUNERATION SCHEDULE */}
      {(activeTableTab === 'all' || activeTableTab === 'construction') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Table 2 — Construction Staff Remuneration Schedule
              </h4>
              <p className="text-xs text-slate-500">Mirrors Monthly Invoice Table 2 (Construction Fees)</p>
            </div>

            {!effectiveReadonly && (
              <button
                type="button"
                onClick={() => {
                  setAddStaffTargetTable('construction');
                  setIsAddStaffOpen(true);
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Staff Position
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300 uppercase tracking-wider font-black border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Position & Assigned Name</th>
                  <th className="py-2.5 px-2 text-center w-14">Unit</th>
                  <th className="py-2.5 px-2 text-right min-w-[100px]">Unit Price (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-2 text-right min-w-[100px] text-purple-700 dark:text-purple-300">Unit Price (USD)</th>}
                  <th className="py-2.5 px-2 text-right min-w-[70px]">Contr. MM</th>
                  <th className="py-2.5 px-3 text-right min-w-[110px] font-bold">Total Fee (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-3 text-right min-w-[110px] font-bold text-purple-700 dark:text-purple-300">Total Fee (USD)</th>}
                  <th className="py-2.5 px-2 text-center w-12">Act</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans text-xs">
                {staffSubtotals.groups.map((group) => (
                  <React.Fragment key={group.categoryKey}>
                    <tr className="bg-slate-50/80 dark:bg-slate-800/80 font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700">
                      <td className="py-2 px-3 text-left" colSpan={isUsdEnabled ? 9 : 8}>
                        {group.label}
                      </td>
                    </tr>
                    {group.rows.map((row, idx) => {
                      const totalAmount = (Number(row.rateEtb) || 0) * (Number(row.mmConstr) || 0);
                      const totalAmountUsd = (Number(row.rateUsd) || 0) * (Number(row.mmConstr) || 0);
                      return (
                        <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                          <td className="py-2 px-3 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <div className="flex flex-col gap-0.5">
                              <input
                                type="text"
                                value={row.position}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'position', e.target.value)}
                                className="w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none text-xs font-bold"
                              />
                              <input
                                type="text"
                                value={row.name}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'name', e.target.value)}
                                className="w-full bg-transparent border-b border-transparent hover:border-slate-200 focus:border-emerald-400 focus:outline-none text-[10px] text-slate-500 font-bold italic"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-500">
                            <input
                              type="text"
                              value={row.unit || 'Month'}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'unit' as any, e.target.value)}
                              className="w-12 text-center bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none text-xs font-mono"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-mono">
                            <input
                              type="number"
                              step="any"
                              value={row.rateEtb}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'rateEtb', parseFloat(e.target.value) || 0)}
                              className="w-24 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none text-xs font-mono"
                            />
                          </td>
                          {isUsdEnabled && (
                            <td className="py-2 px-2 text-right font-mono text-purple-700 dark:text-purple-300">
                              <input
                                type="number"
                                step="any"
                                value={row.rateUsd || 0}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'rateUsd', parseFloat(e.target.value) || 0)}
                                className="w-20 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-purple-500 focus:outline-none text-xs font-mono"
                              />
                            </td>
                          )}
                          <td className="py-2 px-2 text-right font-mono text-slate-600 dark:text-slate-400">
                            <input
                              type="number"
                              step="any"
                              value={row.mmConstr}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateConstructionStaffRow(row.id!, 'mmConstr', parseFloat(e.target.value) || 0)}
                              className="w-16 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none text-xs font-mono"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold">{fmt(totalAmount)}</td>
                          {isUsdEnabled && (
                            <td className="py-2 px-3 text-right font-mono font-bold text-purple-700 dark:text-purple-300">
                              ${fmt(totalAmountUsd)}
                            </td>
                          )}
                          <td className="py-2 px-2 text-center">
                            {!effectiveReadonly ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteConstructionStaffRow(row.id!, row.position)}
                                className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                                title="Delete Row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-mono text-xs">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-emerald-50/40 dark:bg-emerald-950/20 font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 text-[10px]">
                      <td className="py-2 px-3" colSpan={3}>Sub-total ({group.categoryKey})</td>
                      <td className="py-2 px-2 text-right">—</td>
                      {isUsdEnabled && <td className="py-2 px-2 text-right">—</td>}
                      <td className="py-2 px-2 text-right font-mono">{fmt(group.constrMm, 1)}</td>
                      <td className="py-2 px-3 text-right font-mono">{fmt(group.constrEtb)}</td>
                      {isUsdEnabled && (
                        <td className="py-2 px-3 text-right font-mono text-purple-700 dark:text-purple-300">
                          ${fmt(group.constrUsd)}
                        </td>
                      )}
                      <td></td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 font-bold bg-slate-50 dark:bg-slate-800 text-[10px]">
                <tr className="uppercase tracking-tight">
                  <td colSpan={3} className="py-2.5 px-3">Sub-Total 1 Construction Fees:</td>
                  <td className="py-2.5 px-2 text-right">—</td>
                  {isUsdEnabled && <td className="py-2.5 px-2 text-right">—</td>}
                  <td className="py-2.5 px-2 text-right font-mono">{fmt(staffSubtotals.totalConstrMm, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-black">{fmt(staffSubtotals.totalConstrEtb)} ETB</td>
                  {isUsdEnabled && (
                    <td className="py-2.5 px-3 text-right font-mono font-black text-purple-700 dark:text-purple-300">
                      ${fmt(staffSubtotals.totalConstrUsd)} USD
                    </td>
                  )}
                  <td></td>
                </tr>
                {isUsdEnabled && (
                  <tr className="bg-purple-50/60 dark:bg-purple-950/30 border-t border-slate-200 dark:border-slate-700 text-[11px]">
                    <td colSpan={6} className="py-2 px-3 text-purple-900 dark:text-purple-200 font-bold">
                      Combined Construction Fees (ETB + USD × {effRate.toFixed(2)}):
                    </td>
                    <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-slate-900 dark:text-white">
                      {fmt(staffSubtotals.totalConstrEtb + staffSubtotals.totalConstrUsd * effRate)} ETB
                    </td>
                    <td></td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TABLE B — REIMBURSABLE DIRECT EXPENSES SCHEDULE */}
      {(activeTableTab === 'all' || activeTableTab === 'reimbursable') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Table B — Reimbursable Direct Expenses Schedule (Sub Total 2)
              </h4>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Sub-Total 2: {fmt(isUsdEnabled ? reimbursableTotal + reimbursableTotalUsd * effRate : reimbursableTotal)} ETB
                {isUsdEnabled && reimbursableTotalUsd > 0 ? ` (ETB ${fmt(reimbursableTotal)} + $${fmt(reimbursableTotalUsd)} × ${effRate.toFixed(2)})` : ''}
              </p>
            </div>

            {!effectiveReadonly && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetToOfficialReimbursables}
                  className="px-3 py-1.5 bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 cursor-pointer whitespace-nowrap"
                  title="Reset to the 10 standard reimbursable rows"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Standard Items
                </button>
                <button
                  type="button"
                  onClick={handleAddReimbursableItem}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Expense Item
                </button>
              </div>
            )}
          </div>

          {reimbSyncStatus.status === 'error' && (
            <div className="mx-5 mt-3 p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>
                  <strong className="font-semibold">Sync Validation Error: </strong>
                  {reimbSyncStatus.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newTotal = (c1Data.reimbursableList || []).reduce((sum, r) => sum + (Number(r.amountEtb ?? r.contractAmount) || 0), 0);
                  syncReimbursableListToProject(c1Data.reimbursableList || [], newTotal);
                }}
                className="px-3 py-1 bg-rose-200 hover:bg-rose-300 dark:bg-rose-900 text-rose-900 dark:text-rose-100 rounded-lg font-semibold text-xs transition cursor-pointer self-start sm:self-center whitespace-nowrap"
              >
                Re-validate & Sync
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300 uppercase tracking-wider font-black border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 min-w-[240px]">Item Description</th>
                  <th className="py-2.5 px-2 text-center w-16">Unit</th>
                  <th className="py-2.5 px-2 text-right min-w-[105px]">Unit Price (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-2 text-right min-w-[100px] text-purple-700 dark:text-purple-300">Unit Price (USD)</th>}
                  <th className="py-2.5 px-2 text-right min-w-[85px]">Contract Qty</th>
                  <th className="py-2.5 px-3 text-right min-w-[120px]">Contract Amount (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-3 text-right min-w-[110px] text-purple-700 dark:text-purple-300">Amount (USD)</th>}
                  <th className="py-2.5 px-2 text-center w-14">Act</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans text-xs text-slate-800 dark:text-slate-200">
                {(c1Data.reimbursableList || []).length === 0 ? (
                  <tr>
                    <td colSpan={isUsdEnabled ? 9 : 8} className="py-8 text-center text-slate-400">
                      No reimbursable operating expenses defined. Click "+ Add Expense Item" to add.
                    </td>
                  </tr>
                ) : (
                  (c1Data.reimbursableList || []).map((row, idx) => {
                    const contractAmount = (Number(row.amountEtb ?? row.contractAmount) || 0);
                    const contractAmountUsd = (Number(row.amountUsd) || 0);
                    const isRowInError = reimbSyncStatus.invalidRowId === row.id ||
                      (row.rate !== undefined && (isNaN(row.rate) || row.rate < 0)) ||
                      (row.contractQty !== undefined && (isNaN(row.contractQty) || row.contractQty < 0)) ||
                      !(row.item || row.description)?.trim();

                    return (
                      <tr
                        key={row.id}
                        className={`transition ${
                          isRowInError
                            ? 'bg-rose-50/70 dark:bg-rose-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-2 px-3 text-center font-mono text-slate-400 font-bold">
                          <input
                            type="text"
                            value={row.no || String(idx + 1)}
                            disabled={effectiveReadonly}
                            onChange={(e) => handleUpdateReimbursableItem(row.id, 'no', e.target.value)}
                            className="w-10 text-center bg-transparent border-b border-transparent hover:border-amber-300 focus:border-amber-500 focus:outline-none text-xs font-mono font-bold"
                          />
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">
                          <div className="flex flex-col gap-0.5">
                            <input
                              type="text"
                              value={row.item || row.description || ''}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateReimbursableItem(row.id, 'item', e.target.value)}
                              className={`w-full bg-transparent border-b text-xs font-bold focus:outline-none ${
                                !row.item?.trim() 
                                  ? 'border-rose-500 bg-rose-100/50 text-rose-800' 
                                  : 'border-transparent hover:border-slate-300 focus:border-amber-500'
                              }`}
                            />
                            <input
                              type="text"
                              placeholder="Contractual basis / justification"
                              value={row.basis || ''}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateReimbursableItem(row.id, 'basis', e.target.value)}
                              className="w-full bg-transparent border-b border-transparent hover:border-slate-200 focus:border-amber-400 focus:outline-none text-[10px] text-slate-400 italic"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center font-mono text-slate-500">
                          <input
                            type="text"
                            value={row.unit || 'Month'}
                            disabled={effectiveReadonly}
                            onChange={(e) => handleUpdateReimbursableItem(row.id, 'unit', e.target.value)}
                            className="w-12 text-center bg-transparent border-b border-transparent hover:border-slate-300 focus:border-amber-500 focus:outline-none text-xs font-mono"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          <input
                            type="number"
                            step="any"
                            value={row.rate || 0}
                            disabled={effectiveReadonly}
                            onChange={(e) => handleUpdateReimbursableItem(row.id, 'rate', parseFloat(e.target.value))}
                            className={`w-24 text-right bg-transparent border-b text-xs font-mono focus:outline-none ${
                              row.rate !== undefined && (isNaN(row.rate) || row.rate < 0)
                                ? 'border-rose-500 bg-rose-100/50 text-rose-800 font-bold'
                                : 'border-transparent hover:border-slate-300 focus:border-amber-500'
                            }`}
                          />
                        </td>
                        {isUsdEnabled && (
                          <td className="py-2 px-2 text-right font-mono text-purple-700 dark:text-purple-300">
                            <input
                              type="number"
                              step="any"
                              value={row.rateUsd || (row.contractQty ? Number(((row.amountUsd || 0) / row.contractQty).toFixed(2)) : 0)}
                              disabled={effectiveReadonly}
                              onChange={(e) => handleUpdateReimbursableItem(row.id, 'rateUsd', parseFloat(e.target.value))}
                              className="w-20 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-purple-500 focus:outline-none text-xs font-mono"
                            />
                          </td>
                        )}
                        <td className="py-2 px-2 text-right font-mono text-slate-600 dark:text-slate-400">
                          <input
                            type="number"
                            step="any"
                            value={row.contractQty || 1}
                            disabled={effectiveReadonly}
                            onChange={(e) => handleUpdateReimbursableItem(row.id, 'contractQty', parseFloat(e.target.value))}
                            className={`w-16 text-right bg-transparent border-b text-xs font-mono focus:outline-none ${
                              row.contractQty !== undefined && (isNaN(row.contractQty) || row.contractQty < 0)
                                ? 'border-rose-500 bg-rose-100/50 text-rose-800 font-bold'
                                : 'border-transparent hover:border-slate-300 focus:border-amber-500'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                          {fmt(contractAmount)}
                        </td>
                        {isUsdEnabled && (
                          <td className="py-2 px-3 text-right font-mono font-bold text-purple-700 dark:text-purple-300">
                            ${fmt(contractAmountUsd)}
                          </td>
                        )}
                        <td className="py-2 px-2 text-center">
                          {!effectiveReadonly ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteReimbursableItem(row.id)}
                              className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                              title="Delete Row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600 font-mono text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 font-bold bg-amber-50/50 dark:bg-slate-800 text-xs">
                <tr>
                  <td colSpan={isUsdEnabled ? 6 : 5} className="py-2.5 px-3 text-amber-900 dark:text-amber-200 uppercase text-[10px] font-black">
                    Sub-Total 2 (Reimbursable Direct Operating Costs):
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-900 dark:text-white font-black">
                    {fmt(reimbursableTotal)} ETB
                  </td>
                  {isUsdEnabled && (
                    <td className="py-2.5 px-3 text-right font-mono text-purple-700 dark:text-purple-300 font-black">
                      ${fmt(reimbursableTotalUsd)} USD
                    </td>
                  )}
                  <td></td>
                </tr>
                {isUsdEnabled && (
                  <tr className="bg-purple-50/60 dark:bg-purple-950/30 border-t border-slate-200 dark:border-slate-700 text-[11px]">
                    <td colSpan={6} className="py-2 px-3 text-purple-900 dark:text-purple-200 font-bold">
                      Combined Reimbursable Total (ETB + USD × {effRate.toFixed(2)}):
                    </td>
                    <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-slate-900 dark:text-white">
                      {fmt(reimbursableTotal + reimbursableTotalUsd * effRate)} ETB
                    </td>
                    <td></td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TABLE 3 — DEFECT LIABILITY PERIOD (DLP) STAFF REMUNERATION SCHEDULE */}
      {(activeTableTab === 'all' || activeTableTab === 'dlp') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Table 3 — Defect Liability Period (DLP) Staff Remuneration Schedule
              </h4>
              <p className="text-xs text-slate-500">Mirrors Monthly Invoice Table 4 (DLP Claim)</p>
            </div>
            {!effectiveReadonly && (
              <button
                type="button"
                onClick={() => {
                  setAddStaffTargetTable('dlp');
                  setIsAddStaffOpen(true);
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Staff Position
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300 uppercase tracking-wider font-black border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 min-w-[220px]">DLP Personnel Position & Name</th>
                  <th className="py-2.5 px-2 text-center w-16">Unit</th>
                  <th className="py-2.5 px-2 text-right min-w-[105px]">Unit Price (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-2 text-right min-w-[100px] text-purple-700 dark:text-purple-300">Unit Price (USD)</th>}
                  <th className="py-2.5 px-2 text-right min-w-[90px]">Contract MM</th>
                  <th className="py-2.5 px-3 text-right min-w-[110px]">Contract Amount (ETB)</th>
                  {isUsdEnabled && <th className="py-2.5 px-3 text-right min-w-[110px] text-purple-700 dark:text-purple-300">Contract Amount (USD)</th>}
                  <th className="py-2.5 px-2 text-center w-12">Act</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans text-xs">
                {staffSubtotals.dlpGroups.length === 0 ? (
                  <tr>
                    <td colSpan={isUsdEnabled ? 9 : 8} className="py-8 text-center text-slate-400">
                      No DLP personnel allocation rows defined. Click "+ Add Staff Position" to add.
                    </td>
                  </tr>
                ) : (
                  staffSubtotals.dlpGroups.flatMap(g => g.rows).map((row, idx) => {
                    const totalAmount = (Number(row.rateEtb) || 0) * (Number(row.mmDlp) || 0);
                    const totalAmountUsd = (Number(row.rateUsd) || 0) * (Number(row.mmDlp) || 0);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                        <td className="py-2 px-3 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200">
                              <div className="flex flex-col gap-0.5">
                                <input
                                  type="text"
                                  value={row.position}
                                  disabled={effectiveReadonly}
                                  onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'position', e.target.value)}
                                  className="w-full bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none text-xs font-bold"
                                />
                                <input
                                  type="text"
                                  value={row.name}
                                  disabled={effectiveReadonly}
                                  onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'name', e.target.value)}
                                  className="w-full bg-transparent border-b border-transparent hover:border-slate-200 focus:border-indigo-400 focus:outline-none text-[10px] text-slate-500 font-bold italic"
                                />
                              </div>
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-slate-500">
                              <input
                                type="text"
                                value={row.unit || 'Month'}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'unit' as any, e.target.value)}
                                className="w-16 text-center bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none text-xs font-mono"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono">
                              <input
                                type="number"
                                step="any"
                                value={row.rateEtb}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'rateEtb', parseFloat(e.target.value) || 0)}
                                className="w-24 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none text-xs font-mono"
                              />
                            </td>
                            {isUsdEnabled && (
                              <td className="py-2 px-2 text-right font-mono text-purple-700 dark:text-purple-300">
                                <input
                                  type="number"
                                  step="any"
                                  value={row.rateUsd || 0}
                                  disabled={effectiveReadonly}
                                  onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'rateUsd', parseFloat(e.target.value) || 0)}
                                  className="w-20 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-purple-500 focus:outline-none text-xs font-mono"
                                />
                              </td>
                            )}
                            <td className="py-2 px-2 text-right font-mono text-slate-600 dark:text-slate-400">
                              <input
                                type="number"
                                step="any"
                                value={row.mmDlp}
                                disabled={effectiveReadonly}
                                onChange={(e) => handleUpdateDlpStaffRow(row.id!, 'mmDlp', parseFloat(e.target.value) || 0)}
                                className="w-16 text-right bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none text-xs font-mono"
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-slate-700 dark:text-slate-300">
                              {fmt(totalAmount)}
                            </td>
                            {isUsdEnabled && (
                              <td className="py-2 px-3 text-right font-mono font-semibold text-purple-700 dark:text-purple-300">
                                ${fmt(totalAmountUsd)}
                              </td>
                            )}
                            <td className="py-2 px-2 text-center">
                              {!effectiveReadonly ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDlpStaffRow(row.id!, row.position)}
                                  className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                                  title="Delete Row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-600 font-mono text-xs">—</span>
                              )}
                            </td>
                          </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 dark:border-slate-700 font-bold bg-indigo-50/50 dark:bg-slate-800 text-xs">
                <tr>
                  <td colSpan={isUsdEnabled ? 5 : 4} className="py-2.5 px-3 text-indigo-900 dark:text-indigo-200 uppercase text-[10px] font-black">
                    Sub-Total 3 (DLP Staff Remuneration):
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-900 dark:text-white">
                    {fmt(staffSubtotals.totalDlpMm, 1)} MM
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black text-indigo-700 dark:text-indigo-300">
                    {fmt(staffSubtotals.totalDlpEtb)} ETB
                  </td>
                  {isUsdEnabled && (
                    <td className="py-2.5 px-3 text-right font-mono font-black text-purple-700 dark:text-purple-300">
                      ${fmt(staffSubtotals.totalDlpUsd)} USD
                    </td>
                  )}
                  <td></td>
                </tr>
                {isUsdEnabled && (
                  <tr className="bg-purple-50/60 dark:bg-purple-950/30 border-t border-slate-200 dark:border-slate-700 text-[11px]">
                    <td colSpan={6} className="py-2 px-3 text-purple-900 dark:text-purple-200 font-bold">
                      Combined DLP Staff Remuneration (ETB + USD × {effRate.toFixed(2)}):
                    </td>
                    <td colSpan={2} className="py-2 px-3 text-right font-mono font-black text-slate-900 dark:text-white">
                      {fmt(staffSubtotals.totalDlpEtb + staffSubtotals.totalDlpUsd * effRate)} ETB
                    </td>
                    <td></td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ADD STAFF POSITION MODAL */}
      {isAddStaffOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl max-w-lg w-full space-y-5 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Add Staff Position ({addStaffTargetTable === 'construction' ? 'Table 2 — Construction' : 'Table 3 — Defect Liability DLP'})
              </h3>
              <button
                type="button"
                onClick={() => setIsAddStaffOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddStaffRowSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Target Category / Group
                </label>
                <select
                  value={newStaffCategory}
                  onChange={(e) => setNewStaffCategory(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-semibold"
                >
                  <option value="Key Professional">1. Key Professional Staff</option>
                  <option value="Intermediate">2. Intermediate Technical Staff</option>
                  <option value="Support">3. Field & Laboratory Support Personnel</option>
                  {addStaffTargetTable === 'construction' && (
                    <option value="Head Office">4. Head Office Support</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Position Ref / No.
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 1.15"
                    value={newStaffNo}
                    onChange={(e) => setNewStaffNo(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Staff Name
                  </label>
                  <input
                    type="text"
                    value={newStaffName}
                    onChange={(e) => setNewStaffName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Designated Position Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Senior Bridge Engineer"
                  value={newStaffPosition}
                  onChange={(e) => setNewStaffPosition(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                {addStaffTargetTable === 'construction' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Construction MM
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newStaffMmConstr}
                      onChange={(e) => setNewStaffMmConstr(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-mono font-bold"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      DLP MM
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={newStaffMmDlp}
                      onChange={(e) => setNewStaffMmDlp(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-mono font-bold"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Monthly Rate (ETB)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={newStaffRateEtb}
                    onChange={(e) => setNewStaffRateEtb(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-xs font-mono font-bold text-emerald-600"
                  />
                </div>
              </div>

              {isUsdEnabled && (
                <div>
                  <label className="block text-xs font-bold text-purple-700 dark:text-purple-300 mb-1">
                    Monthly Rate (USD)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={newStaffRateUsd}
                    onChange={(e) => setNewStaffRateUsd(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-purple-200 dark:border-purple-800 rounded-xl p-2.5 text-xs font-mono font-bold text-purple-600"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddStaffOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition shadow-xs"
                >
                  Add Position
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
