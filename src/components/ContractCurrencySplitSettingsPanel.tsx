import React, { useState, useMemo } from 'react';
import { 
  Sliders, 
  DollarSign, 
  Coins, 
  CheckCircle2, 
  Sparkles, 
  Percent, 
  Layers, 
  Calculator, 
  Users, 
  Receipt, 
  RotateCcw,
  Info,
  HelpCircle
} from 'lucide-react';
import { 
  ContractStaffRateCondition1, 
  ContractReimbursableCondition1 
} from '../types';

interface Props {
  staffFees: ContractStaffRateCondition1[];
  dlpStaffFees?: ContractStaffRateCondition1[];
  reimbursableList: ContractReimbursableCondition1[];
  contingencyPct: number;
  vatPct: number;
  initialExchangeRate?: number;
  initialAdvancedSplitMode?: boolean;
  isReadonly?: boolean;
  onApplySplits: (
    updatedStaff: ContractStaffRateCondition1[],
    updatedReimbursables: ContractReimbursableCondition1[],
    exchangeRate: number,
    advancedSplitMode?: boolean
  ) => void;
  onClose?: () => void;
}

export const ContractCurrencySplitSettingsPanel: React.FC<Props> = ({
  staffFees,
  dlpStaffFees = [],
  reimbursableList,
  contingencyPct,
  vatPct,
  initialExchangeRate = 125.0,
  initialAdvancedSplitMode = false,
  isReadonly = false,
  onApplySplits,
  onClose
}) => {
  const [exchangeRate, setExchangeRate] = useState<number>(initialExchangeRate > 0 ? initialExchangeRate : 125.0);
  const [advancedSplitMode, setAdvancedSplitMode] = useState<boolean>(initialAdvancedSplitMode);
  const [activeSubSection, setActiveSubSection] = useState<'all' | 'staff' | 'reimbursables'>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Local editable draft state for staff
  const [localStaff, setLocalStaff] = useState<ContractStaffRateCondition1[]>(() => {
    return staffFees.map(s => {
      const baseRate = s.baseRateEtb || s.rateEtb || 0;
      const splitType = s.splitType || (s.rateUsd && s.rateUsd > 0 ? 'percentage' : 'percentage');
      let usdPct = s.usdPercentage;
      let etbPct = s.etbPercentage;

      if (usdPct === undefined) {
        if (s.rateUsd && s.rateUsd > 0 && baseRate > 0) {
          const usdInEtb = s.rateUsd * initialExchangeRate;
          usdPct = Math.min(100, Math.max(0, Math.round((usdInEtb / (s.rateEtb + usdInEtb)) * 100)));
          etbPct = 100 - usdPct;
        } else {
          usdPct = 0;
          etbPct = 100;
        }
      } else {
        etbPct = 100 - (usdPct || 0);
      }

      return {
        ...s,
        baseRateEtb: baseRate,
        splitType,
        usdPercentage: usdPct,
        etbPercentage: etbPct,
        rateEtb: s.rateEtb || baseRate,
        rateUsd: s.rateUsd || 0,
        totalEtb: s.totalEtb || (s.totalMm * (s.rateEtb || baseRate)),
        totalUsd: s.totalUsd || (s.totalMm * (s.rateUsd || 0))
      };
    });
  });

  // Local editable draft state for reimbursables
  const [localReimb, setLocalReimb] = useState<ContractReimbursableCondition1[]>(() => {
    return reimbursableList.map(r => {
      const baseAmount = r.baseAmountEtb || r.amountEtb || 0;
      const splitType = r.splitType || (r.amountUsd && r.amountUsd > 0 ? 'percentage' : 'percentage');
      let usdPct = r.usdPercentage;
      let etbPct = r.etbPercentage;

      if (usdPct === undefined) {
        if (r.amountUsd && r.amountUsd > 0 && baseAmount > 0) {
          const usdInEtb = r.amountUsd * initialExchangeRate;
          usdPct = Math.min(100, Math.max(0, Math.round((usdInEtb / (r.amountEtb + usdInEtb)) * 100)));
          etbPct = 100 - usdPct;
        } else {
          usdPct = 0;
          etbPct = 100;
        }
      } else {
        etbPct = 100 - (usdPct || 0);
      }

      return {
        ...r,
        baseAmountEtb: baseAmount,
        splitType,
        usdPercentage: usdPct,
        etbPercentage: etbPct,
        amountEtb: r.amountEtb || baseAmount,
        amountUsd: r.amountUsd || 0
      };
    });
  });

  // Handlers for Staff Split Adjustments
  const handleStaffSplitTypeChange = (id: string | undefined, newType: 'percentage' | 'fixed') => {
    if (!id) return;
    setLocalStaff(prev => prev.map(s => {
      if (s.id !== id) return s;
      return {
        ...s,
        splitType: newType
      };
    }));
  };

  const handleStaffPercentageChange = (id: string | undefined, usdPercentage: number) => {
    if (!id) return;
    const clampedUsdPct = Math.max(0, Math.min(100, usdPercentage));
    const clampedEtbPct = 100 - clampedUsdPct;

    setLocalStaff(prev => prev.map(s => {
      if (s.id !== id) return s;
      const base = s.baseRateEtb || (s.rateEtb + ((s.rateUsd || 0) * exchangeRate)) || 15000;
      
      const newRateEtb = Number(((base * clampedEtbPct) / 100).toFixed(2));
      const newRateUsd = exchangeRate > 0 
        ? Number(((base * clampedUsdPct) / (100 * exchangeRate)).toFixed(2)) 
        : 0;

      const totalMm = Number(s.totalMm) || (Number(s.mmConstr) || 0) + (Number(s.mmDlp) || 0);
      const newTotalEtb = Number((newRateEtb * totalMm).toFixed(2));
      const newTotalUsd = Number((newRateUsd * totalMm).toFixed(2));

      return {
        ...s,
        baseRateEtb: base,
        splitType: 'percentage',
        usdPercentage: clampedUsdPct,
        etbPercentage: clampedEtbPct,
        rateEtb: newRateEtb,
        rateUsd: newRateUsd,
        totalEtb: newTotalEtb,
        totalUsd: newTotalUsd
      };
    }));
  };

  const handleStaffFixedRateChange = (id: string | undefined, currency: 'ETB' | 'USD', val: number) => {
    if (!id) return;
    setLocalStaff(prev => prev.map(s => {
      if (s.id !== id) return s;
      const totalMm = Number(s.totalMm) || (Number(s.mmConstr) || 0) + (Number(s.mmDlp) || 0);

      const newRateEtb = currency === 'ETB' ? Math.max(0, val) : (s.rateEtb || 0);
      const newRateUsd = currency === 'USD' ? Math.max(0, val) : (s.rateUsd || 0);

      const newTotalEtb = Number((newRateEtb * totalMm).toFixed(2));
      const newTotalUsd = Number((newRateUsd * totalMm).toFixed(2));

      const totalValueInEtb = newRateEtb + (newRateUsd * exchangeRate);
      const calculatedUsdPct = totalValueInEtb > 0 
        ? Math.round(((newRateUsd * exchangeRate) / totalValueInEtb) * 100) 
        : 0;

      return {
        ...s,
        splitType: 'fixed',
        rateEtb: newRateEtb,
        rateUsd: newRateUsd,
        totalEtb: newTotalEtb,
        totalUsd: newTotalUsd,
        usdPercentage: calculatedUsdPct,
        etbPercentage: 100 - calculatedUsdPct
      };
    }));
  };

  // Handlers for Reimbursable Split Adjustments
  const handleReimbSplitTypeChange = (id: string, newType: 'percentage' | 'fixed') => {
    setLocalReimb(prev => prev.map(r => {
      if (r.id !== id) return r;
      return {
        ...r,
        splitType: newType
      };
    }));
  };

  const handleReimbPercentageChange = (id: string, usdPercentage: number) => {
    const clampedUsdPct = Math.max(0, Math.min(100, usdPercentage));
    const clampedEtbPct = 100 - clampedUsdPct;

    setLocalReimb(prev => prev.map(r => {
      if (r.id !== id) return r;
      const base = r.baseAmountEtb || (r.amountEtb + ((r.amountUsd || 0) * exchangeRate)) || 100000;

      const newAmountEtb = Number(((base * clampedEtbPct) / 100).toFixed(2));
      const newAmountUsd = exchangeRate > 0 
        ? Number(((base * clampedUsdPct) / (100 * exchangeRate)).toFixed(2)) 
        : 0;

      return {
        ...r,
        baseAmountEtb: base,
        splitType: 'percentage',
        usdPercentage: clampedUsdPct,
        etbPercentage: clampedEtbPct,
        amountEtb: newAmountEtb,
        amountUsd: newAmountUsd
      };
    }));
  };

  const handleReimbFixedAmountChange = (id: string, currency: 'ETB' | 'USD', val: number) => {
    setLocalReimb(prev => prev.map(r => {
      if (r.id !== id) return r;
      const newAmountEtb = currency === 'ETB' ? Math.max(0, val) : (r.amountEtb || 0);
      const newAmountUsd = currency === 'USD' ? Math.max(0, val) : (r.amountUsd || 0);

      const totalValInEtb = newAmountEtb + (newAmountUsd * exchangeRate);
      const calculatedUsdPct = totalValInEtb > 0
        ? Math.round(((newAmountUsd * exchangeRate) / totalValInEtb) * 100)
        : 0;

      return {
        ...r,
        splitType: 'fixed',
        amountEtb: newAmountEtb,
        amountUsd: newAmountUsd,
        usdPercentage: calculatedUsdPct,
        etbPercentage: 100 - calculatedUsdPct
      };
    }));
  };

  // Bulk Preset Actions
  const applyPresetToAll = (usdPct: number, target: 'all' | 'key' | 'reimb') => {
    if (target === 'all' || target === 'key') {
      setLocalStaff(prev => prev.map(s => {
        if (target === 'key' && s.category !== 'Key Professional' && !s.no?.startsWith('1.')) {
          return s;
        }
        const base = s.baseRateEtb || (s.rateEtb + ((s.rateUsd || 0) * exchangeRate)) || 15000;
        const clampedUsd = Math.max(0, Math.min(100, usdPct));
        const clampedEtb = 100 - clampedUsd;
        const newRateEtb = Number(((base * clampedEtb) / 100).toFixed(2));
        const newRateUsd = exchangeRate > 0 ? Number(((base * clampedUsd) / (100 * exchangeRate)).toFixed(2)) : 0;
        const totalMm = Number(s.totalMm) || (Number(s.mmConstr) || 0) + (Number(s.mmDlp) || 0);

        return {
          ...s,
          baseRateEtb: base,
          splitType: 'percentage',
          usdPercentage: clampedUsd,
          etbPercentage: clampedEtb,
          rateEtb: newRateEtb,
          rateUsd: newRateUsd,
          totalEtb: Number((newRateEtb * totalMm).toFixed(2)),
          totalUsd: Number((newRateUsd * totalMm).toFixed(2))
        };
      }));
    }

    if (target === 'all' || target === 'reimb') {
      setLocalReimb(prev => prev.map(r => {
        const base = r.baseAmountEtb || (r.amountEtb + ((r.amountUsd || 0) * exchangeRate)) || 100000;
        const clampedUsd = Math.max(0, Math.min(100, usdPct));
        const clampedEtb = 100 - clampedUsd;
        const newAmountEtb = Number(((base * clampedEtb) / 100).toFixed(2));
        const newAmountUsd = exchangeRate > 0 ? Number(((base * clampedUsd) / (100 * exchangeRate)).toFixed(2)) : 0;

        return {
          ...r,
          baseAmountEtb: base,
          splitType: 'percentage',
          usdPercentage: clampedUsd,
          etbPercentage: clampedEtb,
          amountEtb: newAmountEtb,
          amountUsd: newAmountUsd
        };
      }));
    }
  };

  // Recalculate across the board when exchange rate changes
  const handleExchangeRateChange = (newRate: number) => {
    const validRate = Math.max(0.01, newRate);
    setExchangeRate(validRate);

    // Recompute percentage-based items with the new rate
    setLocalStaff(prev => prev.map(s => {
      if (s.splitType === 'percentage' && (s.usdPercentage || 0) > 0) {
        const base = s.baseRateEtb || (s.rateEtb + ((s.rateUsd || 0) * validRate));
        const newRateUsd = Number(((base * (s.usdPercentage || 0)) / (100 * validRate)).toFixed(2));
        const totalMm = Number(s.totalMm) || 0;
        return {
          ...s,
          rateUsd: newRateUsd,
          totalUsd: Number((newRateUsd * totalMm).toFixed(2))
        };
      }
      return s;
    }));

    setLocalReimb(prev => prev.map(r => {
      if (r.splitType === 'percentage' && (r.usdPercentage || 0) > 0) {
        const base = r.baseAmountEtb || (r.amountEtb + ((r.amountUsd || 0) * validRate));
        const newAmountUsd = Number(((base * (r.usdPercentage || 0)) / (100 * validRate)).toFixed(2));
        return {
          ...r,
          amountUsd: newAmountUsd
        };
      }
      return r;
    }));
  };

  // Aggregated Summary of the split configuration (including Construction, DLP, and Reimbursables)
  const splitSummary = useMemo(() => {
    const constrStaffEtb = localStaff.reduce((sum, s) => sum + ((Number(s.mmConstr) || 0) * (Number(s.rateEtb) || 0)), 0);
    const constrStaffUsd = localStaff.reduce((sum, s) => sum + ((Number(s.mmConstr) || 0) * (Number(s.rateUsd) || 0)), 0);

    const filteredDlp = (dlpStaffFees || []).filter(
      s => s.category !== 'Head Office' && !s.position?.toLowerCase().includes('project coordinator')
    );
    const dlpStaffEtb = filteredDlp.reduce((sum, s) => sum + ((Number(s.mmDlp) || 0) * (Number(s.rateEtb) || 0)), 0);
    const dlpStaffUsd = filteredDlp.reduce((sum, s) => sum + ((Number(s.mmDlp) || 0) * (Number(s.rateUsd) || 0)), 0);

    const totalStaffFeesEtb = constrStaffEtb + dlpStaffEtb;
    const totalStaffFeesUsd = constrStaffUsd + dlpStaffUsd;

    const totalReimbEtb = localReimb.reduce((sum, r) => sum + (Number(r.amountEtb) || 0), 0);
    const totalReimbUsd = localReimb.reduce((sum, r) => sum + (Number(r.amountUsd) || 0), 0);

    const directSubtotalEtb = totalStaffFeesEtb + totalReimbEtb;
    const directSubtotalUsd = totalStaffFeesUsd + totalReimbUsd;

    const contingencyEtb = directSubtotalEtb * (contingencyPct / 100);
    const contingencyUsd = directSubtotalUsd * (contingencyPct / 100);

    const baseEtb = directSubtotalEtb + contingencyEtb;
    const baseUsd = directSubtotalUsd + contingencyUsd;

    const vatEtb = baseEtb * (vatPct / 100);
    const vatUsd = baseUsd * (vatPct / 100);

    const grandTotalEtb = baseEtb + vatEtb;
    const grandTotalUsd = baseUsd + vatUsd;

    const overallEquivalentInEtb = grandTotalEtb + (grandTotalUsd * exchangeRate);
    const overallUsdSharePct = overallEquivalentInEtb > 0 
      ? ((grandTotalUsd * exchangeRate) / overallEquivalentInEtb) * 100 
      : 0;

    return {
      totalStaffFeesEtb,
      totalStaffFeesUsd,
      totalReimbEtb,
      totalReimbUsd,
      directSubtotalEtb,
      directSubtotalUsd,
      contingencyEtb,
      contingencyUsd,
      vatEtb,
      vatUsd,
      grandTotalEtb,
      grandTotalUsd,
      overallEquivalentInEtb,
      overallUsdSharePct
    };
  }, [localStaff, dlpStaffFees, localReimb, contingencyPct, vatPct, exchangeRate]);

  // Filtering Staff
  const filteredStaff = useMemo(() => {
    return localStaff.filter(s => {
      const matchesSearch = !searchQuery || 
        s.position.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.no.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesCategory = filterCategory === 'all' || 
        (s.category && s.category.toLowerCase().includes(filterCategory.toLowerCase()));

      return matchesSearch && matchesCategory;
    });
  }, [localStaff, searchQuery, filterCategory]);

  const fmt = (num: number | undefined, decimals = 2) => {
    if (num === undefined || isNaN(num)) return '0.00';
    return Number(num).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  };

  const handleApply = () => {
    onApplySplits(localStaff, localReimb, exchangeRate, advancedSplitMode);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Clean Single-Level Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <span>Currency Proportion Configurator</span>
            <span aria-hidden="true">·</span>
            <span>ETB & USD Mixed Remuneration</span>
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            USD / ETB Remuneration & Expense Split Settings
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums">
            <span className="text-slate-500 font-sans">1 USD =</span>
            <input
              type="number"
              step="0.01"
              min="1"
              value={exchangeRate}
              onChange={(e) => handleExchangeRateChange(parseFloat(e.target.value) || 125.0)}
              className="w-16 text-right bg-transparent font-bold text-slate-900 dark:text-white focus:outline-none"
              title="Operational exchange rate used for percentage split conversion"
            />
            <span className="text-slate-500 font-sans">ETB</span>
          </div>

          {!isReadonly && (
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 rounded-lg font-semibold text-xs bg-emerald-600 hover:bg-emerald-700 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Apply Splits</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {/* Hairline Financial Split Impact Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
        <div className="px-5 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Staff Fees (Constr + DLP)</span>
          <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
            {fmt(splitSummary.totalStaffFeesEtb)} ETB
          </div>
          <div className="text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            ${fmt(splitSummary.totalStaffFeesUsd)} USD
          </div>
        </div>
        <div className="px-5 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Reimbursables</span>
          <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
            {fmt(splitSummary.totalReimbEtb)} ETB
          </div>
          <div className="text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            ${fmt(splitSummary.totalReimbUsd)} USD
          </div>
        </div>
        <div className="px-5 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Combined Total (ETB + USD×Rate)</span>
          <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
            {fmt(splitSummary.overallEquivalentInEtb)} ETB
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            ETB {fmt(splitSummary.grandTotalEtb)} + ${fmt(splitSummary.grandTotalUsd)}
          </div>
        </div>
        <div className="px-5 py-3">
          <span className="text-[11px] font-medium text-slate-500 block">Currency Proportion</span>
          <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
            {(100 - splitSummary.overallUsdSharePct).toFixed(1)}% ETB · {splitSummary.overallUsdSharePct.toFixed(1)}% USD
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            1 USD = {exchangeRate.toFixed(2)} ETB
          </div>
        </div>
      </div>

      {/* Quick Global Presets & Sub-Navigation */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Presets:</span>
          <button
            type="button"
            disabled={isReadonly}
            onClick={() => applyPresetToAll(50, 'all')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            50% USD / 50% ETB
          </button>
          <button
            type="button"
            disabled={isReadonly}
            onClick={() => applyPresetToAll(30, 'all')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            30% USD / 70% ETB
          </button>
          <button
            type="button"
            disabled={isReadonly}
            onClick={() => applyPresetToAll(40, 'key')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            40% USD Key Staff Only
          </button>
          <button
            type="button"
            disabled={isReadonly}
            onClick={() => applyPresetToAll(0, 'all')}
            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            100% ETB
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={advancedSplitMode}
              onChange={(e) => setAdvancedSplitMode(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
            />
            <span>Direct ETB & USD Inputs</span>
          </label>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveSubSection('all')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                activeSubSection === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All ({localStaff.length + localReimb.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubSection('staff')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                activeSubSection === 'staff'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Staff ({localStaff.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubSection('reimbursables')}
              className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                activeSubSection === 'reimbursables'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Reimbursables ({localReimb.length})
            </button>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-8">
        {/* SECTION 1: STAFF REMUNERATION SPLIT */}
        {(activeSubSection === 'all' || activeSubSection === 'staff') && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-2 bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 rounded-xl">
                  <Users className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Staff Remuneration Split (Table 2 Construction & Table 3 DLP)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Define individual percentage splits or assign fixed monthly rates in ETB and USD.
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search position or staff..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-semibold"
                >
                  <option value="all">All Categories</option>
                  <option value="Key Professional">Key Professional</option>
                  <option value="Intermediate">Intermediate Staff</option>
                  <option value="Support">Support Staff</option>
                  <option value="Head Office">Head Office</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] font-bold">
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-3 w-12 text-center">No.</th>
                    <th className="py-3 px-4 min-w-[200px]">Position & Nominated Staff</th>
                    <th className="py-3 px-3 text-center w-20">Alloc. MM</th>
                    <th className="py-3 px-3 min-w-[130px] text-center">Split Mode</th>
                    <th className="py-3 px-4 min-w-[240px]">Currency Split Assignment</th>
                    <th className="py-3 px-4 text-right min-w-[140px] text-emerald-700 dark:text-emerald-400">Rate & Total (ETB)</th>
                    <th className="py-3 px-4 text-right min-w-[140px] text-purple-700 dark:text-purple-300 bg-purple-50/30 dark:bg-purple-950/20">Rate & Total (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                  {filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No staff positions match the search or category filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((staff) => {
                      const totalMm = Number(staff.totalMm) || (Number(staff.mmConstr) || 0) + (Number(staff.mmDlp) || 0);
                      const baseRate = staff.baseRateEtb || (staff.rateEtb + ((staff.rateUsd || 0) * exchangeRate)) || 15000;
                      const isPct = staff.splitType !== 'fixed';

                      return (
                        <tr key={staff.id || staff.no} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-400">
                            {staff.no}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {staff.position}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span>{staff.name}</span>
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono">
                                {staff.category || 'General Staff'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold">
                            <div>{fmt(totalMm, 1)} MM</div>
                            <span className="text-[9px] text-slate-400 font-normal">
                              ({staff.mmConstr}c + {staff.mmDlp}d)
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
                              <button
                                type="button"
                                disabled={isReadonly}
                                onClick={() => handleStaffSplitTypeChange(staff.id, 'percentage')}
                                className={`px-2 py-0.5 rounded-md transition ${
                                  isPct 
                                    ? 'bg-purple-600 text-white shadow-2xs' 
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                                }`}
                              >
                                % Pct
                              </button>
                              <button
                                type="button"
                                disabled={isReadonly}
                                onClick={() => handleStaffSplitTypeChange(staff.id, 'fixed')}
                                className={`px-2 py-0.5 rounded-md transition ${
                                  !isPct 
                                    ? 'bg-purple-600 text-white shadow-2xs' 
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                                }`}
                              >
                                Fixed
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {advancedSplitMode ? (
                              <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-purple-50/70 dark:bg-purple-950/40 p-2 rounded-xl border border-purple-300 dark:border-purple-700">
                                <div>
                                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold block">Rate (ETB):</span>
                                  <input
                                    type="number"
                                    step="100"
                                    disabled={isReadonly}
                                    value={staff.rateEtb || 0}
                                    onChange={(e) => handleStaffFixedRateChange(staff.id, 'ETB', parseFloat(e.target.value) || 0)}
                                    className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-emerald-400 dark:border-emerald-600 rounded-lg font-bold text-emerald-700 dark:text-emerald-300 text-right text-xs"
                                  />
                                </div>
                                <div>
                                  <span className="text-[10px] text-purple-700 dark:text-purple-300 font-bold block">Rate (USD):</span>
                                  <input
                                    type="number"
                                    step="10"
                                    disabled={isReadonly}
                                    value={staff.rateUsd || 0}
                                    onChange={(e) => handleStaffFixedRateChange(staff.id, 'USD', parseFloat(e.target.value) || 0)}
                                    className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-purple-400 dark:border-purple-600 rounded-lg font-bold text-purple-700 dark:text-purple-300 text-right text-xs"
                                  />
                                </div>
                              </div>
                            ) : isPct ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11px] font-mono">
                                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                    ETB: {staff.etbPercentage ?? (100 - (staff.usdPercentage || 0))}%
                                  </span>
                                  <span className="text-purple-700 dark:text-purple-300 font-bold">
                                    USD: {staff.usdPercentage || 0}%
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    step="5"
                                    disabled={isReadonly}
                                    value={staff.usdPercentage || 0}
                                    onChange={(e) => handleStaffPercentageChange(staff.id, parseInt(e.target.value) || 0)}
                                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-600"
                                  />
                                  <div className="flex items-center gap-0.5 font-mono text-xs">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      disabled={isReadonly}
                                      value={staff.usdPercentage || 0}
                                      onChange={(e) => handleStaffPercentageChange(staff.id, parseInt(e.target.value) || 0)}
                                      className="w-12 text-center bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded px-1 py-0.5 font-bold text-purple-600"
                                    />
                                    <span className="text-[10px] text-purple-400">%</span>
                                  </div>
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  Baseline: {fmt(baseRate)} ETB/mo
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                <div>
                                  <span className="text-[10px] text-emerald-600 font-bold block">Rate (ETB):</span>
                                  <input
                                    type="number"
                                    step="100"
                                    disabled={isReadonly}
                                    value={staff.rateEtb || 0}
                                    onChange={(e) => handleStaffFixedRateChange(staff.id, 'ETB', parseFloat(e.target.value) || 0)}
                                    className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 rounded-lg font-bold text-emerald-700 dark:text-emerald-400 text-right"
                                  />
                                </div>
                                <div>
                                  <span className="text-[10px] text-purple-600 font-bold block">Rate (USD):</span>
                                  <input
                                    type="number"
                                    step="10"
                                    disabled={isReadonly}
                                    value={staff.rateUsd || 0}
                                    onChange={(e) => handleStaffFixedRateChange(staff.id, 'USD', parseFloat(e.target.value) || 0)}
                                    className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-purple-300 dark:border-purple-700 rounded-lg font-bold text-purple-700 dark:text-purple-300 text-right"
                                  />
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {fmt(staff.rateEtb)} ETB/mo
                            </div>
                            <div className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                              Total: {fmt(staff.totalEtb)} ETB
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono bg-purple-50/20 dark:bg-purple-950/10">
                            <div className="font-bold text-purple-700 dark:text-purple-300">
                              ${fmt(staff.rateUsd)}/mo
                            </div>
                            <div className="text-xs text-purple-600 dark:text-purple-400 font-semibold mt-0.5">
                              Total: ${fmt(staff.totalUsd)}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SECTION 2: REIMBURSABLE EXPENSES SPLIT */}
        {(activeSubSection === 'all' || activeSubSection === 'reimbursables') && (
          <div className="space-y-4">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Reimbursable Expenses Split (Table B)
              </h4>
              <p className="text-xs text-slate-500">
                Assign ETB and USD proportions or fixed contract amounts for direct operating expenses.
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] font-bold">
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 w-12 text-center">#</th>
                    <th className="py-2.5 px-4 min-w-[220px]">Expense Item</th>
                    <th className="py-2.5 px-3 text-center w-28">Split Mode</th>
                    <th className="py-2.5 px-4 min-w-[220px]">Currency Split</th>
                    <th className="py-2.5 px-4 text-right min-w-[130px] text-emerald-700 dark:text-emerald-400">Amount (ETB)</th>
                    <th className="py-2.5 px-4 text-right min-w-[130px] text-indigo-700 dark:text-indigo-300">Amount (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {localReimb.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No reimbursable items defined.
                      </td>
                    </tr>
                  ) : (
                    localReimb.map((item, idx) => {
                      const isPct = item.splitType !== 'fixed';
                      return (
                        <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 font-bold">
                            {item.no || idx + 1}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {item.item || item.description}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.unit || 'Month'} · Qty {item.contractQty || 1}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                              <button
                                type="button"
                                disabled={isReadonly}
                                onClick={() => handleReimbSplitTypeChange(item.id, 'percentage')}
                                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                                  isPct ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-semibold' : 'text-slate-500'
                                }`}
                              >
                                %
                              </button>
                              <button
                                type="button"
                                disabled={isReadonly}
                                onClick={() => handleReimbSplitTypeChange(item.id, 'fixed')}
                                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                                  !isPct ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-semibold' : 'text-slate-500'
                                }`}
                              >
                                Fixed
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            {advancedSplitMode || !isPct ? (
                              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                                <input
                                  type="number"
                                  step="100"
                                  disabled={isReadonly}
                                  value={item.amountEtb || 0}
                                  onChange={(e) => handleReimbFixedAmountChange(item.id, 'ETB', parseFloat(e.target.value) || 0)}
                                  className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-right font-semibold"
                                />
                                <input
                                  type="number"
                                  step="10"
                                  disabled={isReadonly}
                                  value={item.amountUsd || 0}
                                  onChange={(e) => handleReimbFixedAmountChange(item.id, 'USD', parseFloat(e.target.value) || 0)}
                                  className="w-full px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-right font-semibold"
                                />
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex justify-between text-[11px] font-mono tabular-nums">
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    ETB {item.etbPercentage ?? (100 - (item.usdPercentage || 0))}%
                                  </span>
                                  <span className="text-indigo-600 dark:text-indigo-300">
                                    USD {item.usdPercentage || 0}%
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    step="5"
                                    disabled={isReadonly}
                                    value={item.usdPercentage || 0}
                                    onChange={(e) => handleReimbPercentageChange(item.id, parseInt(e.target.value, 10) || 0)}
                                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                                  />
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    disabled={isReadonly}
                                    value={item.usdPercentage || 0}
                                    onChange={(e) => handleReimbPercentageChange(item.id, parseInt(e.target.value, 10) || 0)}
                                    className="w-12 text-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-mono text-xs"
                                  />
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {fmt(item.amountEtb)} ETB
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300">
                            ${fmt(item.amountUsd)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}


        {/* Action Button Footer */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Info className="w-4 h-4 text-purple-500 shrink-0" />
            <span>
              Applying splits automatically updates Table 1 Summary, Table 2 Construction, Table 3 DLP, and Table 4 Reimbursables, enabling dual-currency tracking across all consultant tables.
            </span>
          </div>

          <div className="flex items-center gap-3">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 transition cursor-pointer"
              >
                Back to Schedules
              </button>
            )}

            {!isReadonly && (
              <button
                type="button"
                onClick={handleApply}
                className="px-6 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Apply Splits & Update Contract Schedule</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
