import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Project,
  ResourceMobilizationItem,
  MaterialProductionItem,
  MonthlyResourceRecord,
  User,
  SiteEquipmentRegistryItem,
  canUnlockLocks,
  isIctUserAdmin,
} from '../types';
import { EquipmentRegistrySubPage } from './EquipmentRegistrySubPage';
import {
  checkEquipmentSpelling,
  countRegisteredEquipmentByName,
  getActivePlatesByEquipmentName,
  inferStandardEquipmentType,
  isPersonnelResourceItem,
  normalizeEquipmentNameKey,
  STANDARD_EQUIPMENT_TYPES,
} from '../lib/equipmentFleetRegistry';
import {
  Plus,
  Trash2,
  Truck,
  Calendar,
  RefreshCw,
  Download,
  Filter,
  Check,
  Lock,
  Unlock,
  ShieldCheck,
  Wand2,
  AlertTriangle,
  Search,
  X,
} from 'lucide-react';
import {
  linkAndRecalculateMonthlyResourceRecords as linkAndRecalculateMonthlyRecords,
  isLogisticsProductionItem,
  getMonthlyDailyProductionTotalsMap,
} from '../lib/dailyActivitiesSync';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';
import { SubmittalConfirmModal, ConfirmDialogState } from './SubmittalModals';

interface AccountingInputProps {
  value: number;
  onChange?: (val: number) => void;
  disabled?: boolean;
  className?: string;
  decimals?: number;
}

function AccountingInput({
  value,
  onChange,
  disabled = false,
  className = '',
  decimals = 2,
}: AccountingInputProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [localVal, setLocalVal] = useState(value.toString());

  React.useEffect(() => {
    if (!isEditing) {
      setLocalVal(value === 0 ? '' : value.toString());
    }
  }, [value, isEditing]);

  const handleBlur = () => {
    setIsEditing(false);
    if (onChange) {
      let clean = localVal.replace(/,/g, '').trim();
      let isNegative = false;
      if (clean.startsWith('(') && clean.endsWith(')')) {
        isNegative = true;
        clean = clean.slice(1, -1);
      }
      let num = parseFloat(clean);
      if (isNegative) num = -num;
      onChange(isNaN(num) ? 0 : num);
    }
  };

  let displayVal = '';
  if (value === 0) {
    displayVal = '—';
  } else if (value < 0) {
    displayVal = `(${Math.abs(value).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })})`;
  } else {
    displayVal = value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  return (
    <input
      type="text"
      value={isEditing ? localVal : displayVal}
      disabled={disabled}
      onChange={(e) => setLocalVal(e.target.value)}
      onFocus={() => {
        setIsEditing(true);
        setLocalVal(value === 0 ? '' : value.toString());
      }}
      onBlur={handleBlur}
      className={`w-full bg-transparent text-right border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-semibold tabular-nums px-1.5 py-1 text-slate-800 dark:text-zinc-100 disabled:cursor-not-allowed outline-none transition ${className}`}
    />
  );
}

interface AutoWrapTextInputProps {
  value: string;
  onChange?: (val: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  title?: string;
}

function AutoWrapTextInput({
  value,
  onChange,
  disabled = false,
  className = '',
  placeholder = '',
  title,
}: AutoWrapTextInputProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.max(22, textareaRef.current.scrollHeight)}px`;
    }
  }, [value]);

  if (disabled) {
    return (
      <div
        title={title || value}
        className={`w-full whitespace-normal break-words py-0.5 px-1 leading-snug ${className}`}
      >
        {value || <span className="opacity-40 italic">{placeholder || '—'}</span>}
      </div>
    );
  }

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={value}
      title={title || value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => {
        if (onChange) onChange(e.target.value);
        e.target.style.height = 'auto';
        e.target.style.height = `${Math.max(22, e.target.scrollHeight)}px`;
      }}
      className={`w-full bg-transparent border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md px-1.5 py-0.5 resize-none whitespace-normal break-words leading-snug outline-none transition ${className}`}
    />
  );
}

function getProgressTone(pct: number): string {
  if (pct >= 100) return 'text-emerald-700 dark:text-emerald-400';
  if (pct >= 80) return 'text-blue-700 dark:text-blue-400';
  if (pct >= 50) return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

function detectSupplyCategory(desc: string, currentCategory?: string): string {
  if (currentCategory && currentCategory !== 'Supply' && currentCategory !== 'General') {
    return currentCategory;
  }
  const text = desc.toLowerCase();
  if (
    text.includes('steel') ||
    text.includes('rebar') ||
    text.includes('reinforcement') ||
    text.includes('mesh')
  ) {
    return 'Steel & Reinforcement';
  }
  if (text.includes('cement') || text.includes('ppc') || text.includes('opc') || text.includes('binder')) {
    return 'Cement & Binders';
  }
  if (
    text.includes('bitumen') ||
    text.includes('asphalt binder') ||
    text.includes('emulsion') ||
    text.includes('prime coat')
  ) {
    return 'Bitumen & Asphalt Logistics';
  }
  if (
    text.includes('fuel') ||
    text.includes('diesel') ||
    text.includes('lubricant') ||
    text.includes('gas oil') ||
    text.includes('oil')
  ) {
    return 'Fuel & Energy Logistics';
  }
  if (
    text.includes('pipe') ||
    text.includes('cmp') ||
    text.includes('culvert') ||
    text.includes('drainage') ||
    text.includes('gabion')
  ) {
    return 'Pipes & Drainage Structures';
  }
  if (
    text.includes('geotextile') ||
    text.includes('fabric') ||
    text.includes('membrane') ||
    text.includes('geosynthetic')
  ) {
    return 'Geosynthetics & Filters';
  }
  if (
    text.includes('explosive') ||
    text.includes('dynamite') ||
    text.includes('detonator') ||
    text.includes('blasting')
  ) {
    return 'Explosives & Blasting';
  }
  return 'General Logistics & Supplies';
}

const SUPPLY_CATEGORIES = [
  'Steel & Reinforcement',
  'Cement & Binders',
  'Bitumen & Asphalt Logistics',
  'Fuel & Energy Logistics',
  'Pipes & Drainage Structures',
  'Geosynthetics & Filters',
  'Explosives & Blasting',
  'General Logistics & Supplies',
];

interface ResourceMobilizationViewProps {
  project: Project;
  allProjects?: Project[];
  currentUser?: User | null;
  onUpdateProject: (fields: Partial<Project>, section: string) => void;
  isReadonly?: boolean;
}

type LogisticsTab = 'supplies' | 'production' | 'equipment' | 'plateRegistry' | 'personnel' | 'history';

export default function ResourceMobilizationView({
  project,
  allProjects = [],
  currentUser = null,
  onUpdateProject,
  isReadonly = false,
}: ResourceMobilizationViewProps) {
  const resolvedCurrentUser: User | null = useMemo(() => {
    if (currentUser) return currentUser;
    try {
      const raw =
        localStorage.getItem('era_current_user_obj') || localStorage.getItem('currentUser');
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }, [currentUser]);

  const isDirectorateAdmin = isStrictDirectorateAdmin(resolvedCurrentUser);
  const isMasterAdmin = isStrictMasterAdmin(resolvedCurrentUser);
  const canUnlockResourceMonth = canUnlockLocks(resolvedCurrentUser);

  const currentUserEmail =
    resolvedCurrentUser?.fullName ||
    resolvedCurrentUser?.username ||
    project.lastModifiedBy ||
    'Authorized Officer';

  const monthlyRecords: MonthlyResourceRecord[] = useMemo(() => {
    if (project.monthlyResourceRecords && project.monthlyResourceRecords.length > 0) {
      return linkAndRecalculateMonthlyRecords(project.monthlyResourceRecords);
    }

    const defaultRec: MonthlyResourceRecord = {
      id: 'mrec_2026_09',
      month: '2026-09',
      monthName: 'September 2026',
      recordedDate: '2026-09-12',
      recordedBy: currentUserEmail,
      status: 'Approved',
      notes: 'Initial monthly baseline synchronized from master project mobilization schedule.',
      resourceMobilization: project.resourceMobilization || [],
      materialProduction: project.materialProduction || [],
    };

    return linkAndRecalculateMonthlyRecords([defaultRec]);
  }, [
    project.monthlyResourceRecords,
    project.resourceMobilization,
    project.materialProduction,
    currentUserEmail,
  ]);

  const [selectedMonthId, setSelectedMonthId] = useState<string>(
    () => monthlyRecords[0]?.id || 'mrec_2026_09'
  );

  const activeRecord: MonthlyResourceRecord = useMemo(() => {
    const found = monthlyRecords.find((r) => r.id === selectedMonthId);
    return found || monthlyRecords[0];
  }, [monthlyRecords, selectedMonthId]);

  const previousRecord: MonthlyResourceRecord | null = useMemo(() => {
    const sortedAsc = [...monthlyRecords].sort((a, b) => a.month.localeCompare(b.month));
    const activeIndex = sortedAsc.findIndex((r) => r.id === activeRecord.id);
    return activeIndex > 0 ? sortedAsc[activeIndex - 1] : null;
  }, [monthlyRecords, activeRecord.id]);

  const isLatestMonth = monthlyRecords.length > 0 && activeRecord.id === monthlyRecords[0].id;
  const latestRecord = monthlyRecords[0];
  const isActiveMonthLocked = Boolean(activeRecord?.isLocked);
  const isEffectiveReadonly = Boolean(isReadonly || isActiveMonthLocked);

  const [activeTab, setActiveTab] = useState<LogisticsTab>('supplies');
  const [supplySearch, setSupplySearch] = useState('');
  const [productionSearch, setProductionSearch] = useState('');
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const [personnelSearch, setPersonnelSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [notice, setNotice] = useState<{ type: 'error' | 'info'; message: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const [showAddEquipPanel, setShowAddEquipPanel] = useState(false);
  const [newEquipType, setNewEquipType] = useState('');
  const [newEquipName, setNewEquipName] = useState('');
  const [newEquipOrigPlan, setNewEquipOrigPlan] = useState('0');
  const [newEquipRevPlan, setNewEquipRevPlan] = useState('0');
  const [newEquipFormMsg, setNewEquipFormMsg] = useState('');

  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [newMonthStr, setNewMonthStr] = useState('2026-10');
  const [newMonthName, setNewMonthName] = useState('October 2026');
  const [newMonthNotes, setNewMonthNotes] = useState('');
  const [newMonthPrefill, setNewMonthPrefill] = useState<
    'copy_clear_actuals' | 'copy_all' | 'blank'
  >('copy_clear_actuals');
  const [newMonthStatus, setNewMonthStatus] = useState<'Approved' | 'Submitted' | 'Draft'>(
    'Draft'
  );

  const persistRecords = (updatedRecords: MonthlyResourceRecord[], logMsg: string) => {
    const recalculated = linkAndRecalculateMonthlyRecords(updatedRecords);
    const newLatest = recalculated[0];

    onUpdateProject(
      {
        monthlyResourceRecords: recalculated,
        resourceMobilization: newLatest ? newLatest.resourceMobilization : [],
        materialProduction: newLatest ? newLatest.materialProduction : [],
      },
      logMsg
    );
  };

  const updateActiveRecord = (partial: Partial<MonthlyResourceRecord>, logMsg: string) => {
    if (isEffectiveReadonly) return;
    const updated = monthlyRecords.map((r) =>
      r.id === activeRecord.id ? { ...r, ...partial } : r
    );
    persistRecords(updated, logMsg);
  };

  const currentMobList = activeRecord.resourceMobilization || [];
  const currentMatList = activeRecord.materialProduction || [];

  const siteEquipmentRegistry: SiteEquipmentRegistryItem[] = useMemo(() => {
    if (Array.isArray(project.equipmentRegistry)) return project.equipmentRegistry;
    try {
      const raw = localStorage.getItem(`era_equip_registry_${project.id}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, [project.id, project.equipmentRegistry]);

  const getRegistryAvailability = (desc: string) => {
    const plates = getActivePlatesByEquipmentName(siteEquipmentRegistry, desc);
    return { count: plates.length, plates };
  };

  const equipmentItems = useMemo(
    () =>
      currentMobList.filter((item) => {
        if (item.category === 'personnel') return false;
        if (item.category === 'equipment') return true;
        return !isPersonnelResourceItem(item);
      }),
    [currentMobList]
  );

  const personnelItems = useMemo(
    () =>
      currentMobList.filter((item) => {
        if (item.category === 'personnel') return true;
        if (item.category === 'equipment') return false;
        return isPersonnelResourceItem(item);
      }),
    [currentMobList]
  );

  const productionItems = useMemo(
    () => currentMatList.filter((item) => isLogisticsProductionItem(item)),
    [currentMatList]
  );

  const supplyItems = useMemo(
    () => currentMatList.filter((item) => !isLogisticsProductionItem(item)),
    [currentMatList]
  );

  const dailyProductionSyncMap = useMemo(
    () => getMonthlyDailyProductionTotalsMap(project, activeRecord.month),
    [project, activeRecord.month]
  );

  const availableSupplyCategories = useMemo(() => {
    const categories = new Set<string>();
    supplyItems.forEach((item) => {
      categories.add(detectSupplyCategory(item.desc, item.category));
    });
    return Array.from(categories).sort();
  }, [supplyItems]);

  // Executive strip metrics
  const summaryStats = useMemo(() => {
    const supplyOnTrack = supplyItems.filter((item) => {
      const target = item.monthlyTarget || 0;
      const actual = item.thisMonth || 0;
      const pct = target > 0 ? (actual / target) * 100 : actual > 0 ? 100 : 0;
      return pct >= 80;
    }).length;

    const prodOnTrack = productionItems.filter((item) => {
      const target = item.monthlyTarget || 0;
      const actual = item.thisMonth || 0;
      const pct = target > 0 ? (actual / target) * 100 : actual > 0 ? 100 : 0;
      return pct >= 80;
    }).length;

    let equipPlan = 0;
    let equipAvail = 0;
    let equipDeficit = 0;
    equipmentItems.forEach((item) => {
      const avail = getRegistryAvailability(item.desc).count;
      const plan = item.revisedPlan > 0 ? item.revisedPlan : item.originalPlan;
      equipPlan += plan;
      equipAvail += avail;
      equipDeficit += Math.max(0, plan - avail);
    });
    const equipPct = equipPlan > 0 ? Math.min(100, Math.round((equipAvail / equipPlan) * 100)) : 100;

    let staffPlan = 0;
    let staffAvail = 0;
    let staffDeficit = 0;
    personnelItems.forEach((item) => {
      const plan = item.revisedPlan > 0 ? item.revisedPlan : item.originalPlan;
      staffPlan += plan;
      staffAvail += item.available || 0;
      staffDeficit += Math.max(0, plan - (item.available || 0));
    });
    const staffPct = staffPlan > 0 ? Math.min(100, Math.round((staffAvail / staffPlan) * 100)) : 100;

    return {
      supplyOnTrack,
      prodOnTrack,
      equipPlan,
      equipAvail,
      equipDeficit,
      equipPct,
      staffPlan,
      staffAvail,
      staffDeficit,
      staffPct,
    };
  }, [supplyItems, productionItems, equipmentItems, personnelItems, siteEquipmentRegistry]);

  // Resource handlers
  const handleResourceChange = (
    id: string,
    field: keyof ResourceMobilizationItem,
    value: string | number
  ) => {
    if (isEffectiveReadonly) return;
    const prevTarget = currentMobList.find((i) => i.id === id);
    const updated = currentMobList.map((item) => {
      if (item.id !== id) return item;
      const draft: ResourceMobilizationItem = { ...item, [field]: value };
      const isEquip = !isPersonnelResourceItem(draft);
      if (isEquip) {
        const regName = field === 'desc' ? String(value) : draft.desc;
        const oldKey = prevTarget ? normalizeEquipmentNameKey(prevTarget.desc) : '';
        const matchedFromOldName =
          field === 'desc' && oldKey && oldKey !== normalizeEquipmentNameKey(regName)
            ? siteEquipmentRegistry.filter(
                (r) => Boolean(r.active) && normalizeEquipmentNameKey(r.name) === oldKey
              ).length
            : 0;
        draft.available =
          matchedFromOldName > 0
            ? matchedFromOldName
            : countRegisteredEquipmentByName(siteEquipmentRegistry, regName);
      }
      const plan = draft.revisedPlan > 0 ? draft.revisedPlan : draft.originalPlan;
      draft.deficiency = Math.max(0, plan - draft.available);
      return draft;
    });

    let updatedRegistry: SiteEquipmentRegistryItem[] | undefined;
    if (field === 'desc' && prevTarget && !isPersonnelResourceItem(prevTarget)) {
      const oldKey = normalizeEquipmentNameKey(prevTarget.desc);
      const nextName = String(value).trim();
      const nextKey = normalizeEquipmentNameKey(nextName);
      if (oldKey && nextKey && oldKey !== nextKey) {
        let changed = false;
        const nextReg = siteEquipmentRegistry.map((r) => {
          if (normalizeEquipmentNameKey(r.name) === oldKey) {
            changed = true;
            return { ...r, name: nextName };
          }
          return r;
        });
        if (changed) {
          updatedRegistry = nextReg;
          try {
            localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(nextReg));
          } catch {}
        }
      }
    }

    const updatedRecords = monthlyRecords.map((r) =>
      r.id === activeRecord.id ? { ...r, resourceMobilization: updated } : r
    );
    const recalculated = linkAndRecalculateMonthlyRecords(updatedRecords);
    const newLatest = recalculated[0];
    onUpdateProject(
      {
        monthlyResourceRecords: recalculated,
        resourceMobilization: newLatest ? newLatest.resourceMobilization : [],
        materialProduction: newLatest ? newLatest.materialProduction : [],
        ...(updatedRegistry ? { equipmentRegistry: updatedRegistry } : {}),
      },
      `Updated ${activeRecord.monthName} resource mobilization: ${field}`
    );
  };

  const handleAddResourceRow = (isPersonnel: boolean) => {
    if (isEffectiveReadonly) return;
    if (!isPersonnel) {
      setShowAddEquipPanel(true);
      setNewEquipFormMsg('');
      return;
    }
    const newItem: ResourceMobilizationItem = {
      id: 'res_' + Date.now(),
      desc: 'New Key Personnel Title',
      category: 'personnel',
      originalPlan: 0,
      revisedPlan: 0,
      available: 0,
      deficiency: 0,
      breakdown: 'Operational on site',
    };

    updateActiveRecord(
      { resourceMobilization: [...currentMobList, newItem] },
      `Added personnel row to ${activeRecord.monthName}`
    );
  };

  const handleConfirmAddEquipment = () => {
    if (isEffectiveReadonly) return;
    const rawName = newEquipName.trim() || newEquipType.trim();
    if (!rawName) {
      setNewEquipFormMsg('Please select an Equipment Type or enter an Equipment Name.');
      return;
    }
    const spell = checkEquipmentSpelling(rawName);
    const finalName = spell.hasMistake ? spell.corrected : rawName;
    const origPlan = Math.max(0, parseInt(newEquipOrigPlan, 10) || 0);
    const revPlan = Math.max(0, parseInt(newEquipRevPlan, 10) || 0);
    const plan = revPlan > 0 ? revPlan : origPlan;
    const available = countRegisteredEquipmentByName(siteEquipmentRegistry, finalName);

    const newItem: ResourceMobilizationItem = {
      id: 'res_' + Date.now(),
      desc: finalName,
      category: 'equipment',
      originalPlan: origPlan,
      revisedPlan: revPlan,
      available,
      deficiency: Math.max(0, plan - available),
      breakdown: 'Operational on site',
    };

    updateActiveRecord(
      { resourceMobilization: [...currentMobList, newItem] },
      `Added machinery row "${finalName}" to ${activeRecord.monthName}`
    );

    if (spell.hasMistake) {
      setNewEquipFormMsg(`Corrected "${rawName}" to "${finalName}".`);
    } else {
      setNewEquipFormMsg('');
    }
    setNewEquipType('');
    setNewEquipName('');
    setNewEquipOrigPlan('0');
    setNewEquipRevPlan('0');
    if (!spell.hasMistake) {
      setShowAddEquipPanel(false);
    }
  };

  const misspelledEquipmentRows = useMemo(
    () =>
      equipmentItems
        .map((item) => ({ item, check: checkEquipmentSpelling(item.desc) }))
        .filter(({ check }) => check.hasMistake),
    [equipmentItems]
  );

  const handleFixAllEquipmentSpelling = () => {
    if (isEffectiveReadonly || misspelledEquipmentRows.length === 0) return;
    const fixMap = new Map<string, string>();
    misspelledEquipmentRows.forEach(({ item, check }) => {
      fixMap.set(item.id, check.corrected);
    });

    const renameMap = new Map<string, string>();
    const updated = currentMobList.map((item) => {
      const fixed = fixMap.get(item.id);
      if (!fixed) return item;
      renameMap.set(normalizeEquipmentNameKey(item.desc), fixed);
      const avail =
        countRegisteredEquipmentByName(siteEquipmentRegistry, item.desc) ||
        countRegisteredEquipmentByName(siteEquipmentRegistry, fixed);
      const plan = item.revisedPlan > 0 ? item.revisedPlan : item.originalPlan;
      return {
        ...item,
        desc: fixed,
        available: avail,
        deficiency: Math.max(0, plan - avail),
      };
    });

    let updatedRegistry: SiteEquipmentRegistryItem[] | undefined;
    if (renameMap.size > 0) {
      let changed = false;
      const nextReg = siteEquipmentRegistry.map((r) => {
        const replacement = renameMap.get(normalizeEquipmentNameKey(r.name));
        if (replacement) {
          changed = true;
          return { ...r, name: replacement };
        }
        return r;
      });
      if (changed) {
        updatedRegistry = nextReg;
        try {
          localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(nextReg));
        } catch {}
      }
    }

    const updatedRecords = monthlyRecords.map((r) =>
      r.id === activeRecord.id ? { ...r, resourceMobilization: updated } : r
    );
    const recalculated = linkAndRecalculateMonthlyRecords(updatedRecords);
    const newLatest = recalculated[0];
    onUpdateProject(
      {
        monthlyResourceRecords: recalculated,
        resourceMobilization: newLatest ? newLatest.resourceMobilization : [],
        materialProduction: newLatest ? newLatest.materialProduction : [],
        ...(updatedRegistry ? { equipmentRegistry: updatedRegistry } : {}),
      },
      `Corrected spelling for ${misspelledEquipmentRows.length} equipment item(s) in ${activeRecord.monthName}`
    );
  };

  const handleDeleteResourceRow = (id: string) => {
    if (isEffectiveReadonly) return;
    const updated = currentMobList.filter((item) => item.id !== id);
    updateActiveRecord(
      { resourceMobilization: updated },
      `Removed resource row from ${activeRecord.monthName}`
    );
  };

  // Material handlers
  const handleMaterialChange = (
    id: string,
    field: keyof MaterialProductionItem,
    value: string | number
  ) => {
    if (isEffectiveReadonly) return;
    const updated = currentMatList.map((item) => {
      if (item.id !== id) return item;
      const draft: MaterialProductionItem = { ...item, [field]: value };

      const prevTotal = draft.previousMonthTotal || 0;
      const thisMonthVal = Number(draft.thisMonth) || 0;
      draft.totalToDate = prevTotal + thisMonthVal;

      const stockNum = Number(draft.availableStock) || 0;
      draft.used = Math.max(0, draft.totalToDate - stockNum);

      const scopeStr = draft.scope || '';
      const scopeClean = scopeStr.replace(/,/g, '').match(/[\d.]+/);
      const scopeNum = scopeClean ? parseFloat(scopeClean[0]) : 0;
      draft.remainingBalance = Math.max(0, scopeNum - draft.totalToDate);

      return draft;
    });

    updateActiveRecord(
      { materialProduction: updated },
      `Updated ${activeRecord.monthName} material: ${field}`
    );
  };

  const handleAddMaterialRow = (isProduction: boolean) => {
    if (isEffectiveReadonly) return;
    const newItem: MaterialProductionItem = {
      id: 'mat_' + Date.now(),
      desc: isProduction ? 'New Crusher / Batching Material' : 'New Logistical Supply Material',
      category: isProduction ? 'Production' : 'Steel & Reinforcement',
      scope: isProduction ? '50,000 M3' : '1,000 Ton',
      monthlyTarget: 500,
      previousMonthTotal: 0,
      thisMonth: 0,
      totalToDate: 0,
      used: 0,
      availableStock: 0,
      remainingBalance: 0,
    };

    updateActiveRecord(
      { materialProduction: [...currentMatList, newItem] },
      `Added ${isProduction ? 'production' : 'supply'} material to ${activeRecord.monthName}`
    );
  };

  const handleDeleteMaterialRow = (id: string) => {
    if (isEffectiveReadonly) return;
    const updated = currentMatList.filter((item) => item.id !== id);
    updateActiveRecord(
      { materialProduction: updated },
      `Deleted material row from ${activeRecord.monthName}`
    );
  };

  // Monthly record modal & actions
  const openNewMonthModal = (sourceRecord: MonthlyResourceRecord) => {
    const [yearStr, monthStr] = sourceRecord.month.split('-');
    let year = parseInt(yearStr, 10);
    let month = parseInt(monthStr, 10) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const nextMonthStr = `${year}-${String(month).padStart(2, '0')}`;
    const dateObj = new Date(year, month - 1, 1);
    const nextMonthName = dateObj.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    setNewMonthStr(nextMonthStr);
    setNewMonthName(nextMonthName);
    setNewMonthPrefill('copy_clear_actuals');
    setNewMonthStatus('Draft');
    setNewMonthNotes(`Monthly log for ${nextMonthName} based on ${sourceRecord.monthName}.`);
    setIsRecordModalOpen(true);
  };

  const handleCreateNewMonth = () => {
    if (isReadonly) return;
    if (!newMonthStr || !newMonthName) return;

    const exists = monthlyRecords.some((r) => r.month === newMonthStr);
    if (exists) {
      setNotice({
        type: 'error',
        message: `A monthly record for ${newMonthStr} already exists. Select it from the Reporting Month dropdown to edit.`,
      });
      return;
    }

    let prefilledMob: ResourceMobilizationItem[] = [];
    let prefilledMat: MaterialProductionItem[] = [];

    if (newMonthPrefill === 'copy_clear_actuals') {
      prefilledMob = latestRecord.resourceMobilization.map((item) => ({ ...item }));
      prefilledMat = latestRecord.materialProduction.map((item) => {
        const prevTotal = item.totalToDate || 0;
        const stock = item.availableStock || 0;
        return {
          ...item,
          previousMonthTotal: prevTotal,
          thisMonth: 0,
          totalToDate: prevTotal,
          used: Math.max(0, prevTotal - stock),
          remainingBalance: item.remainingBalance || 0,
        };
      });
    } else if (newMonthPrefill === 'copy_all') {
      prefilledMob = latestRecord.resourceMobilization.map((item) => ({ ...item }));
      prefilledMat = latestRecord.materialProduction.map((item) => ({ ...item }));
    }

    const newRecordId = 'mrec_' + newMonthStr.replace('-', '_');
    const newRecord: MonthlyResourceRecord = {
      id: newRecordId,
      month: newMonthStr,
      monthName: newMonthName,
      recordedDate: new Date().toISOString().split('T')[0],
      recordedBy: currentUserEmail,
      status: newMonthStatus,
      isLocked: false,
      notes: newMonthNotes || `Monthly logistical record for ${newMonthName}.`,
      resourceMobilization: prefilledMob,
      materialProduction: prefilledMat,
    };

    const updated = [newRecord, ...monthlyRecords];
    persistRecords(updated, `Created new monthly resource log for ${newMonthName}`);
    setSelectedMonthId(newRecordId);
    setIsRecordModalOpen(false);
    setNewMonthNotes('');
    setNotice(null);
  };

  const handleDeleteMonth = (recordId: string) => {
    if (isReadonly) return;
    if (monthlyRecords.length <= 1) {
      setNotice({
        type: 'info',
        message: 'At least one monthly record must remain in the project log.',
      });
      return;
    }
    const target = monthlyRecords.find((r) => r.id === recordId);
    if (target?.isLocked) {
      setNotice({
        type: 'error',
        message: `${target.monthName} is locked by Directorate Admin. Only Master Admin can unlock it before removal.`,
      });
      return;
    }
    setConfirmDialog({
      title: 'Delete Monthly Record',
      message: `Delete the monthly record for ${target?.monthName || 'this month'}? This cannot be undone.`,
      confirmLabel: 'Delete Record',
      onConfirm: () => {
        setConfirmDialog(null);
        const updated = monthlyRecords.filter((r) => r.id !== recordId);
        persistRecords(updated, `Deleted monthly record for ${target?.monthName}`);
        if (selectedMonthId === recordId && updated[0]) {
          setSelectedMonthId(updated[0].id);
        }
      },
    });
  };

  const executeToggleLockMonth = (targetRecord: MonthlyResourceRecord, currentlyLocked: boolean) => {
    const nowIso = new Date().toISOString();
    const actorName =
      resolvedCurrentUser?.fullName ||
      resolvedCurrentUser?.username ||
      (currentlyLocked ? 'Master Admin' : 'Directorate Admin');

    const updated = monthlyRecords.map((rec) => {
      if (rec.id !== targetRecord.id) return rec;
      if (!currentlyLocked) {
        return {
          ...rec,
          status: 'Approved' as const,
          isLocked: true,
          approvedByDirectorate: true,
          approvedBy: actorName,
          approvedAt: nowIso,
          lockedBy: actorName,
          lockedAt: nowIso,
          unlockedBy: undefined,
          unlockedAt: undefined,
        };
      }
      return {
        ...rec,
        status: 'Draft' as const,
        isLocked: false,
        approvedByDirectorate: false,
        approvedBy: undefined,
        approvedAt: undefined,
        lockedBy: undefined,
        lockedAt: undefined,
        unlockedBy: actorName,
        unlockedAt: nowIso,
      };
    });

    const unlockerRoleLabel = isIctUserAdmin(resolvedCurrentUser) ? 'ICT User Admin' : 'Master Admin';
    persistRecords(
      updated,
      !currentlyLocked
        ? `Directorate Admin (${actorName}) approved & locked ${targetRecord.monthName} Logistics data`
        : `${unlockerRoleLabel} (${actorName}) reverted lock to edit format for ${targetRecord.monthName} Logistics data`
    );
  };

  const handleToggleLockMonth = (targetRecord: MonthlyResourceRecord, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const currentlyLocked = Boolean(targetRecord.isLocked);
    if (isReadonly && !(currentlyLocked && canUnlockResourceMonth)) return;

    if (currentlyLocked) {
      if (!canUnlockResourceMonth) {
        setNotice({
          type: 'error',
          message: `Only Master Admin or ICT User Admin can unlock ${targetRecord.monthName} once approved and locked.`,
        });
        return;
      }
      setConfirmDialog({
        title: `Unlock ${targetRecord.monthName}`,
        message: `Unlock ${targetRecord.monthName} so authorized users can edit it?`,
        confirmLabel: 'Unlock Month',
        onConfirm: () => {
          setConfirmDialog(null);
          executeToggleLockMonth(targetRecord, true);
        },
      });
    } else {
      if (!isDirectorateAdmin) {
        setNotice({
          type: 'error',
          message: 'Only Directorate Admin can approve and lock monthly logistics records.',
        });
        return;
      }
      setConfirmDialog({
        title: `Approve & Lock ${targetRecord.monthName}`,
        message: `Approve and lock ${targetRecord.monthName}? Figures will become read-only until unlocked by Master Admin.`,
        confirmLabel: 'Approve & Lock',
        onConfirm: () => {
          setConfirmDialog(null);
          executeToggleLockMonth(targetRecord, false);
        },
      });
    }
  };

  const handleExportCSV = () => {
    const rows = [
      ['Ethiopian Roads Administration - Monthly Logistics & Resources Record'],
      [
        `Project: ${project.name}`,
        `Contractor: ${project.contractor}`,
        `Consultant: ${project.supervisionConsultant?.firmName || 'Supervision Consultant'}`,
      ],
      [
        `Period: ${activeRecord.monthName}`,
        `Status: ${activeRecord.isLocked ? 'Approved & Locked' : activeRecord.status}`,
        `Recorded By: ${activeRecord.recordedBy || 'N/A'}`,
      ],
      [''],
      ['--- MATERIAL SUPPLY & DELIVERIES ---'],
      [
        'Category',
        'Material Description',
        'Contract Scope',
        'Monthly Target',
        'Previous Month Total',
        'Delivered This Month',
        'Total To Date',
        'Completion %',
        'Used',
        'Available Stock',
        'Remaining Balance',
      ],
      ...supplyItems.map((item) => {
        const prev = item.previousMonthTotal || 0;
        const actual = item.thisMonth || 0;
        const total = prev + actual;
        const target = item.monthlyTarget || 0;
        const pct = target > 0 ? Math.round((actual / target) * 100) : actual > 0 ? 100 : 0;
        return [
          detectSupplyCategory(item.desc, item.category),
          item.desc,
          item.scope,
          target,
          prev,
          actual,
          total,
          `${pct}%`,
          item.used || 0,
          item.availableStock,
          item.remainingBalance,
        ];
      }),
      [''],
      ['--- OWN MATERIAL PRODUCTION ---'],
      [
        'Material Description',
        'Contract Scope',
        'Monthly Target',
        'Previous Month Total',
        'Produced This Month',
        'Total To Date',
        'Completion %',
        'In Stock',
        'Remaining Balance',
      ],
      ...productionItems.map((item) => {
        const prev = item.previousMonthTotal || 0;
        const actual = item.thisMonth || 0;
        const total = prev + actual;
        const target = item.monthlyTarget || 0;
        const pct = target > 0 ? Math.round((actual / target) * 100) : actual > 0 ? 100 : 0;
        return [
          item.desc,
          item.scope,
          target,
          prev,
          actual,
          total,
          `${pct}%`,
          item.availableStock,
          item.remainingBalance,
        ];
      }),
      [''],
      ['--- EQUIPMENT MOBILIZATION ---'],
      ['Equipment Description', 'Original Plan', 'Revised Plan', 'Available On Site', 'Deficiency', 'Status'],
      ...equipmentItems.map((item) => {
        const regAvail = countRegisteredEquipmentByName(siteEquipmentRegistry, item.desc);
        const plan = item.revisedPlan > 0 ? item.revisedPlan : item.originalPlan;
        const def = Math.max(0, plan - regAvail);
        return [item.desc, item.originalPlan, item.revisedPlan, regAvail, def, item.breakdown];
      }),
      [''],
      ['--- KEY PERSONNEL MOBILIZATION ---'],
      ['Personnel Title', 'Original Plan', 'Revised Plan', 'Available', 'Deficiency', 'Duty Details'],
      ...personnelItems.map((item) => [
        item.desc,
        item.originalPlan,
        item.revisedPlan,
        item.available,
        item.deficiency,
        item.breakdown,
      ]),
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      rows.map((e) => e.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Logistics_Record_${project.id || 'ERA'}_${activeRecord.month}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const activePlateCount = useMemo(
    () => (project.equipmentRegistry || []).filter((r) => r.active).length,
    [project.equipmentRegistry]
  );

  return (
    <div className="space-y-5">
      {/* Clean Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-zinc-100">
            Logistics &amp; Resources
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{activeRecord.monthName}</span>
            <span aria-hidden="true">·</span>
            <span>{isLatestMonth ? 'Latest reporting period' : 'Historical archive'}</span>
            {isActiveMonthLocked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  Locked by Directorate Admin
                </span>
              </>
            )}
            {!isLatestMonth && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedMonthId(latestRecord.id)}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Jump to latest
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={selectedMonthId}
              onChange={(e) => setSelectedMonthId(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-zinc-100 font-semibold focus:outline-none cursor-pointer pr-1"
            >
              {monthlyRecords.map((r, idx) => (
                <option
                  key={r.id}
                  value={r.id}
                  className="bg-white dark:bg-slate-900 text-slate-800 dark:text-zinc-100"
                >
                  {r.monthName}
                  {idx === 0 ? ' (Latest)' : ''} · {r.isLocked ? 'Locked' : r.status}
                </option>
              ))}
            </select>
          </div>

          {!isReadonly && (
            <button
              type="button"
              onClick={() => openNewMonthModal(latestRecord)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Month
            </button>
          )}

          {!isReadonly && !isActiveMonthLocked && isDirectorateAdmin && (
            <button
              type="button"
              onClick={(e) => handleToggleLockMonth(activeRecord, e)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Approve &amp; Lock
            </button>
          )}

          {isActiveMonthLocked && canUnlockResourceMonth && (
            <button
              type="button"
              onClick={(e) => handleToggleLockMonth(activeRecord, e)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition cursor-pointer whitespace-nowrap"
            >
              <Unlock className="w-3.5 h-3.5" />
              Unlock Month
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Inline Notice Banner */}
      {notice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            notice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Lock Banner (only when locked) */}
      {isActiveMonthLocked && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              <strong>{activeRecord.monthName}</strong> is approved and locked by{' '}
              {activeRecord.approvedBy || activeRecord.lockedBy || 'Directorate Admin'}
              {activeRecord.approvedAt
                ? ` on ${new Date(activeRecord.approvedAt).toLocaleDateString()}`
                : ''}
              . Figures are read-only until unlocked by Master Admin.
            </span>
          </div>
        </div>
      )}

      {/* Single Unboxed 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Material Supplies
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {supplyItems.length} Items
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.supplyOnTrack} / {supplyItems.length} ≥ 80% monthly target
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Own Production
          </div>
          <div className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {productionItems.length} Plants
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.prodOnTrack} / {productionItems.length} on target ·{' '}
            {dailyProductionSyncMap.size} daily synced
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Equipment Readiness
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              {summaryStats.equipPct}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              ({summaryStats.equipAvail}/{summaryStats.equipPlan})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.equipDeficit > 0
              ? `${summaryStats.equipDeficit} unit shortage`
              : `${activePlateCount} active plates registered`}
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Key Personnel
          </div>
          <div className="mt-1 flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-slate-900 dark:text-zinc-100">
              {summaryStats.staffPct}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              ({summaryStats.staffAvail}/{summaryStats.staffPlan})
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.staffDeficit > 0
              ? `${summaryStats.staffDeficit} position deficit`
              : 'All planned roles filled'}
          </div>
        </div>
      </div>

      {/* Clean Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          {(
            [
              { id: 'supplies', label: `Supplies (${supplyItems.length})` },
              { id: 'production', label: `Production (${productionItems.length})` },
              { id: 'equipment', label: `Equipment (${equipmentItems.length})` },
              { id: 'plateRegistry', label: `Plate Registry (${activePlateCount})` },
              { id: 'personnel', label: `Personnel (${personnelItems.length})` },
              { id: 'history', label: `Monthly Archives (${monthlyRecords.length})` },
            ] as { id: LogisticsTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {!isEffectiveReadonly && monthlyRecords.length > 1 && (
          <button
            type="button"
            onClick={() => handleDeleteMonth(activeRecord.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-transparent hover:border-rose-200 dark:hover:border-rose-900 transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Month
          </button>
        )}
      </div>

      {/* TAB 1: MATERIAL SUPPLIES */}
      {activeTab === 'supplies' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Material Supply &amp; Deliveries — {activeRecord.monthName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total To Date updates automatically from Previous Month + Delivered This Month.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bg-transparent text-slate-700 dark:text-slate-300 font-medium cursor-pointer outline-none"
                >
                  <option value="All">All Categories ({availableSupplyCategories.length})</option>
                  {availableSupplyCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search materials..."
                  value={supplySearch}
                  onChange={(e) => setSupplySearch(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs w-44 text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {!isEffectiveReadonly && (
                <button
                  type="button"
                  onClick={() => handleAddMaterialRow(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Supply
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 min-w-[180px]">Material</th>
                  <th className="py-2.5 px-3 w-36">Category</th>
                  <th className="py-2.5 px-3 w-28">Scope</th>
                  <th className="py-2.5 px-3 text-right w-24">Target</th>
                  <th className="py-2.5 px-3 text-right w-24">Prev. Month</th>
                  <th className="py-2.5 px-3 text-right w-24">This Month</th>
                  <th className="py-2.5 px-3 text-right w-28">Total To Date</th>
                  <th className="py-2.5 px-3 text-right w-24">Progress</th>
                  <th className="py-2.5 px-3 text-right w-20">Used</th>
                  <th className="py-2.5 px-3 text-right w-24">In Stock</th>
                  <th className="py-2.5 px-3 text-right w-24">Remaining</th>
                  {!isEffectiveReadonly && <th className="py-2.5 px-3 text-center w-10">Del</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {supplyItems
                  .filter((item) => {
                    const matchesSearch =
                      item.desc.toLowerCase().includes(supplySearch.toLowerCase()) ||
                      (item.scope || '').toLowerCase().includes(supplySearch.toLowerCase());
                    const cat = detectSupplyCategory(item.desc, item.category);
                    const matchesCategory = categoryFilter === 'All' || cat === categoryFilter;
                    return matchesSearch && matchesCategory;
                  })
                  .map((item) => {
                    const prevTotal = item.previousMonthTotal || 0;
                    const actualThisMonth = item.thisMonth || 0;
                    const totalToDate = prevTotal + actualThisMonth;
                    const target = item.monthlyTarget || 0;
                    const completionPct =
                      target > 0
                        ? Math.round((actualThisMonth / target) * 100)
                        : actualThisMonth > 0
                          ? 100
                          : 0;
                    const detectedCat = detectSupplyCategory(item.desc, item.category);

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.desc}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'desc', val)}
                            className="font-semibold text-slate-900 dark:text-zinc-100 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={detectedCat}
                            disabled={isEffectiveReadonly}
                            onChange={(e) => handleMaterialChange(item.id, 'category', e.target.value)}
                            className="w-full text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-slate-700 dark:text-slate-300 font-medium cursor-pointer"
                          >
                            {SUPPLY_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.scope}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'scope', val)}
                            className="font-mono text-slate-600 dark:text-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={item.monthlyTarget || 0}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'monthlyTarget', val)}
                            decimals={0}
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={prevTotal}
                            disabled={previousRecord !== null || isEffectiveReadonly}
                            onChange={(val) =>
                              handleMaterialChange(item.id, 'previousMonthTotal', val)
                            }
                            decimals={0}
                            className="text-slate-500 dark:text-slate-400"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={actualThisMonth}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'thisMonth', val)}
                            decimals={0}
                            className="text-indigo-700 dark:text-indigo-400 font-bold"
                          />
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                          {totalToDate.toLocaleString('en-US')}
                        </td>
                        <td className="py-2 px-3 text-right align-top tabular-nums">
                          <span className={`font-bold ${getProgressTone(completionPct)}`}>
                            {completionPct}%
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {(item.used || 0).toLocaleString('en-US')}
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={item.availableStock || 0}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'availableStock', val)}
                            decimals={0}
                            className="text-emerald-700 dark:text-emerald-400"
                          />
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          {(item.remainingBalance || 0).toLocaleString('en-US')}
                        </td>
                        {!isEffectiveReadonly && (
                          <td className="py-2 px-2 text-center align-top">
                            <button
                              type="button"
                              onClick={() => handleDeleteMaterialRow(item.id)}
                              title="Delete row"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}

                {supplyItems.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-10 px-4 text-center text-slate-400">
                      No material supply items recorded for {activeRecord.monthName}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: OWN PLANT PRODUCTION */}
      {activeTab === 'production' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Own Plant Production — {activeRecord.monthName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Crushers, asphalt batching, and concrete plants synced with Daily Activities production logs.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search production..."
                  value={productionSearch}
                  onChange={(e) => setProductionSearch(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs w-44 text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {!isEffectiveReadonly && (
                <button
                  type="button"
                  onClick={() => handleAddMaterialRow(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Plant
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 min-w-[180px]">Plant / Material</th>
                  <th className="py-2.5 px-3 w-28">Scope</th>
                  <th className="py-2.5 px-3 text-right w-24">Target</th>
                  <th className="py-2.5 px-3 text-right w-24">Prev. Month</th>
                  <th className="py-2.5 px-3 text-right w-28">This Month</th>
                  <th className="py-2.5 px-3 text-right w-28">Total To Date</th>
                  <th className="py-2.5 px-3 text-right w-24">Progress</th>
                  <th className="py-2.5 px-3 text-right w-20">Used</th>
                  <th className="py-2.5 px-3 text-right w-24">In Stock</th>
                  <th className="py-2.5 px-3 text-right w-24">Remaining</th>
                  {!isEffectiveReadonly && <th className="py-2.5 px-3 text-center w-10">Del</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {productionItems
                  .filter((item) => item.desc.toLowerCase().includes(productionSearch.toLowerCase()))
                  .map((item) => {
                    const prevTotal = item.previousMonthTotal || 0;
                    const actualThisMonth = item.thisMonth || 0;
                    const totalToDate = prevTotal + actualThisMonth;
                    const target = item.monthlyTarget || 0;
                    const completionPct =
                      target > 0
                        ? Math.round((actualThisMonth / target) * 100)
                        : actualThisMonth > 0
                          ? 100
                          : 0;
                    const dailyInfo = dailyProductionSyncMap.get(item.id);

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.desc}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'desc', val)}
                            className="font-semibold text-slate-900 dark:text-zinc-100 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.scope}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'scope', val)}
                            className="font-mono text-slate-600 dark:text-slate-300 text-xs"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={item.monthlyTarget || 0}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'monthlyTarget', val)}
                            decimals={0}
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={prevTotal}
                            disabled={previousRecord !== null || isEffectiveReadonly}
                            onChange={(val) =>
                              handleMaterialChange(item.id, 'previousMonthTotal', val)
                            }
                            decimals={0}
                            className="text-slate-500 dark:text-slate-400"
                          />
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={actualThisMonth}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'thisMonth', val)}
                            decimals={0}
                            className="text-indigo-700 dark:text-indigo-400 font-bold"
                          />
                          {dailyInfo && (
                            <div className="text-right text-[10px] font-mono text-slate-400 pr-1.5 mt-0.5 tabular-nums">
                              Daily: {dailyInfo.dailySum.toLocaleString()} ({dailyInfo.dayCount}d)
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                          {totalToDate.toLocaleString('en-US')}
                        </td>
                        <td className="py-2 px-3 text-right align-top tabular-nums">
                          <span className={`font-bold ${getProgressTone(completionPct)}`}>
                            {completionPct}%
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {(item.used || 0).toLocaleString('en-US')}
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AccountingInput
                            value={item.availableStock || 0}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleMaterialChange(item.id, 'availableStock', val)}
                            decimals={0}
                            className="text-emerald-700 dark:text-emerald-400"
                          />
                        </td>
                        <td className="py-2 px-3 text-right align-top font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          {(item.remainingBalance || 0).toLocaleString('en-US')}
                        </td>
                        {!isEffectiveReadonly && (
                          <td className="py-2 px-2 text-center align-top">
                            <button
                              type="button"
                              onClick={() => handleDeleteMaterialRow(item.id)}
                              title="Delete row"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}

                {productionItems.length === 0 && (
                  <tr>
                    <td colSpan={11} className="py-10 px-4 text-center text-slate-400">
                      No production stations recorded. Click &ldquo;Add Plant&rdquo; to add one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: EQUIPMENT MOBILIZATION */}
      {activeTab === 'equipment' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Equipment Mobilization — {activeRecord.monthName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                On-site availability syncs automatically from active units in the Plate Registry.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search machinery..."
                  value={equipmentSearch}
                  onChange={(e) => setEquipmentSearch(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs w-44 text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {!isEffectiveReadonly && misspelledEquipmentRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleFixAllEquipmentSpelling}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Fix Spelling ({misspelledEquipmentRows.length})
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('plateRegistry')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                Plate Registry
              </button>

              {!isEffectiveReadonly && (
                <button
                  type="button"
                  onClick={() => handleAddResourceRow(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Equipment
                </button>
              )}
            </div>
          </div>

          {!isEffectiveReadonly && showAddEquipPanel && (() => {
            const liveSpell = checkEquipmentSpelling(newEquipName);
            return (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Add Equipment to {activeRecord.monthName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddEquipPanel(false);
                      setNewEquipFormMsg('');
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Equipment Type
                    </label>
                    <select
                      value={newEquipType}
                      onChange={(e) => {
                        const val = e.target.value;
                        const prevType = newEquipType;
                        setNewEquipType(val);
                        if (!newEquipName.trim() || newEquipName.trim() === prevType) {
                          setNewEquipName(val === 'Other' ? '' : val);
                        }
                        if (newEquipFormMsg) setNewEquipFormMsg('');
                      }}
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 outline-none focus:border-indigo-500 text-slate-900 dark:text-white"
                    >
                      <option value="">Select type...</option>
                      {STANDARD_EQUIPMENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Equipment Name *
                    </label>
                    <input
                      type="text"
                      value={newEquipName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewEquipName(val);
                        const inferred = inferStandardEquipmentType(val);
                        if (inferred && !newEquipType) setNewEquipType(inferred);
                        if (newEquipFormMsg) setNewEquipFormMsg('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmAddEquipment();
                        }
                      }}
                      placeholder="e.g. Dump Truck, Excavator..."
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 outline-none focus:border-indigo-500 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Orig. / Rev. Plan
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min="0"
                        value={newEquipOrigPlan}
                        onChange={(e) => setNewEquipOrigPlan(e.target.value)}
                        className="w-1/2 text-xs font-mono text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-2 outline-none"
                      />
                      <input
                        type="number"
                        min="0"
                        value={newEquipRevPlan}
                        onChange={(e) => setNewEquipRevPlan(e.target.value)}
                        className="w-1/2 text-xs font-mono text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-2 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={handleConfirmAddEquipment}
                      className="w-full h-[34px] px-3 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Row
                    </button>
                  </div>
                </div>

                {liveSpell.hasMistake && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Suggested spelling: <strong>{liveSpell.corrected}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNewEquipName(liveSpell.corrected);
                        const inferred = inferStandardEquipmentType(liveSpell.corrected);
                        if (inferred) setNewEquipType(inferred);
                      }}
                      className="font-semibold underline cursor-pointer"
                    >
                      Use correction
                    </button>
                  </div>
                )}

                {newEquipFormMsg && (
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{newEquipFormMsg}</span>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 min-w-[200px]">Equipment Description</th>
                  <th className="py-2.5 px-3 text-center w-24">Orig. Plan</th>
                  <th className="py-2.5 px-3 text-center w-24">Rev. Plan</th>
                  <th className="py-2.5 px-3 text-center w-24">On Site</th>
                  <th className="py-2.5 px-3 text-center w-24">Deficiency</th>
                  <th className="py-2.5 px-3 w-32">Readiness</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Operational Status</th>
                  {!isEffectiveReadonly && <th className="py-2.5 px-3 text-center w-10">Del</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {equipmentItems
                  .filter((item) => item.desc.toLowerCase().includes(equipmentSearch.toLowerCase()))
                  .map((item) => {
                    const { count: liveAvailable, plates: livePlates } = getRegistryAvailability(
                      item.desc
                    );
                    const plan = item.revisedPlan > 0 ? item.revisedPlan : item.originalPlan;
                    const liveDeficiency = Math.max(0, plan - liveAvailable);
                    const readiness =
                      plan > 0 ? Math.min(100, Math.round((liveAvailable / plan) * 100)) : 100;
                    const plateTooltip =
                      livePlates.length > 0
                        ? `Registered plates (${livePlates.length}): ${livePlates
                            .map((p) => p.plateNumber)
                            .join(', ')}`
                        : 'No active units registered in Plate Registry';

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.desc}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleResourceChange(item.id, 'desc', val)}
                            className="font-semibold text-slate-900 dark:text-zinc-100 text-xs"
                          />
                          {!isEffectiveReadonly && (() => {
                            const spell = checkEquipmentSpelling(item.desc);
                            if (!spell.hasMistake) return null;
                            return (
                              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-amber-700 dark:text-amber-300 px-1.5">
                                <span>Spelling: {spell.corrected}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleResourceChange(item.id, 'desc', spell.corrected)
                                  }
                                  className="font-semibold underline cursor-pointer"
                                >
                                  Fix
                                </button>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-2 text-center align-top">
                          <input
                            type="number"
                            value={item.originalPlan}
                            disabled={isEffectiveReadonly}
                            onChange={(e) =>
                              handleResourceChange(
                                item.id,
                                'originalPlan',
                                parseInt(e.target.value, 10) || 0
                              )
                            }
                            className="w-14 bg-transparent text-center border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-semibold tabular-nums py-1 outline-none disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="py-2 px-2 text-center align-top">
                          <input
                            type="number"
                            value={item.revisedPlan}
                            disabled={isEffectiveReadonly}
                            onChange={(e) =>
                              handleResourceChange(
                                item.id,
                                'revisedPlan',
                                parseInt(e.target.value, 10) || 0
                              )
                            }
                            className="w-14 bg-transparent text-center border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-semibold tabular-nums py-1 outline-none disabled:cursor-not-allowed"
                          />
                        </td>
                        <td
                          title={plateTooltip}
                          className="py-2 px-3 text-center align-top font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums"
                        >
                          {liveAvailable}
                        </td>
                        <td className="py-2 px-3 text-center align-top font-mono font-bold tabular-nums">
                          <span
                            className={
                              liveDeficiency > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {liveDeficiency}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 align-top tabular-nums">
                          <div className="flex items-center justify-between text-[11px] font-semibold">
                            <span
                              className={
                                readiness >= 100
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : readiness >= 60
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {readiness}%
                            </span>
                            <span className="text-slate-400 font-mono text-[10px]">
                              {liveAvailable}/{plan}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              whileInView={{ width: `${readiness}%` }}
                              viewport={{ once: true }}
                              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                              className={`h-full rounded-full ${
                                readiness >= 100
                                  ? 'bg-emerald-500'
                                  : readiness >= 60
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <AutoWrapTextInput
                            value={item.breakdown}
                            disabled={isEffectiveReadonly}
                            onChange={(val) => handleResourceChange(item.id, 'breakdown', val)}
                            className="text-slate-600 dark:text-slate-400 text-xs"
                          />
                        </td>
                        {!isEffectiveReadonly && (
                          <td className="py-2 px-2 text-center align-top">
                            <button
                              type="button"
                              onClick={() => handleDeleteResourceRow(item.id)}
                              title="Delete row"
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}

                {equipmentItems.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-slate-400">
                      No equipment logged. Click &ldquo;Add Equipment&rdquo; to add rows.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: PLATE REGISTRY */}
      {activeTab === 'plateRegistry' && (
        <EquipmentRegistrySubPage
          project={project}
          allProjects={allProjects}
          onUpdateProject={onUpdateProject}
          onGoToMobilization={() => setActiveTab('equipment')}
          isReadonly={isReadonly}
        />
      )}

      {/* TAB 5: KEY PERSONNEL */}
      {activeTab === 'personnel' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Key Personnel — {activeRecord.monthName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Site engineers, specialists, and project leadership availability against plan.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search personnel..."
                  value={personnelSearch}
                  onChange={(e) => setPersonnelSearch(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs w-44 text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {!isEffectiveReadonly && (
                <button
                  type="button"
                  onClick={() => handleAddResourceRow(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Personnel
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse text-slate-700 dark:text-slate-200">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 min-w-[200px]">Role / Designation</th>
                  <th className="py-2.5 px-3 text-center w-24">Orig. Plan</th>
                  <th className="py-2.5 px-3 text-center w-24">Rev. Plan</th>
                  <th className="py-2.5 px-3 text-center w-24">Available</th>
                  <th className="py-2.5 px-3 text-center w-24">Deficiency</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Duty Station / Notes</th>
                  {!isEffectiveReadonly && <th className="py-2.5 px-3 text-center w-10">Del</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {personnelItems
                  .filter((item) => item.desc.toLowerCase().includes(personnelSearch.toLowerCase()))
                  .map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2 px-2 align-top">
                        <AutoWrapTextInput
                          value={item.desc}
                          disabled={isEffectiveReadonly}
                          onChange={(val) => handleResourceChange(item.id, 'desc', val)}
                          className="font-semibold text-slate-900 dark:text-zinc-100 text-xs"
                        />
                      </td>
                      <td className="py-2 px-2 text-center align-top">
                        <input
                          type="number"
                          value={item.originalPlan}
                          disabled={isEffectiveReadonly}
                          onChange={(e) =>
                            handleResourceChange(
                              item.id,
                              'originalPlan',
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-14 bg-transparent text-center border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-semibold tabular-nums py-1 outline-none disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-2 px-2 text-center align-top">
                        <input
                          type="number"
                          value={item.revisedPlan}
                          disabled={isEffectiveReadonly}
                          onChange={(e) =>
                            handleResourceChange(
                              item.id,
                              'revisedPlan',
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-14 bg-transparent text-center border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-semibold tabular-nums py-1 outline-none disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-2 px-2 text-center align-top">
                        <input
                          type="number"
                          value={item.available}
                          disabled={isEffectiveReadonly}
                          onChange={(e) =>
                            handleResourceChange(
                              item.id,
                              'available',
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-14 bg-transparent text-center border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-950 rounded-md font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums py-1 outline-none disabled:cursor-not-allowed"
                        />
                      </td>
                      <td className="py-2 px-3 text-center align-top font-mono font-bold tabular-nums">
                        <span
                          className={
                            item.deficiency > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {item.deficiency}
                        </span>
                      </td>
                      <td className="py-2 px-2 align-top">
                        <AutoWrapTextInput
                          value={item.breakdown}
                          disabled={isEffectiveReadonly}
                          onChange={(val) => handleResourceChange(item.id, 'breakdown', val)}
                          className="text-slate-600 dark:text-slate-400 text-xs"
                        />
                      </td>
                      {!isEffectiveReadonly && (
                        <td className="py-2 px-2 text-center align-top">
                          <button
                            type="button"
                            onClick={() => handleDeleteResourceRow(item.id)}
                            title="Delete row"
                            className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}

                {personnelItems.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-slate-400">
                      No personnel records logged. Click &ldquo;Add Personnel&rdquo; to add roles.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 6: MONTHLY ARCHIVES */}
      {activeTab === 'history' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Monthly Archives
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any recorded period to view or update its resource and material register.
              </p>
            </div>

            {!isReadonly && (
              <button
                type="button"
                onClick={() => openNewMonthModal(latestRecord)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Month
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {monthlyRecords.map((rec, index) => {
              const isSelected = rec.id === activeRecord.id;
              const mobCount = rec.resourceMobilization?.length || 0;
              const matCount = rec.materialProduction?.length || 0;

              return (
                <div
                  key={rec.id}
                  className={`rounded-xl p-4 border transition flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-900 dark:border-slate-400'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                          {rec.monthName}
                        </h3>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {rec.month}
                          {index === 0 ? ' · Latest' : ''}
                          {' · '}
                          {rec.isLocked ? 'Locked' : rec.status}
                        </div>
                      </div>
                      {rec.isLocked && (
                        <Lock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums pt-1">
                      {mobCount} resources · {matCount} materials
                    </div>

                    {rec.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {rec.notes}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedMonthId(rec.id)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition inline-flex items-center gap-1 cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      {isSelected ? 'Viewing' : 'Select'}
                    </button>

                    <div className="flex items-center gap-1.5">
                      {!isReadonly && !rec.isLocked && isDirectorateAdmin && (
                        <button
                          type="button"
                          onClick={(e) => handleToggleLockMonth(rec, e)}
                          className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Lock
                        </button>
                      )}

                      {rec.isLocked && canUnlockResourceMonth && (
                        <button
                          type="button"
                          onClick={(e) => handleToggleLockMonth(rec, e)}
                          className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Unlock
                        </button>
                      )}

                      {!isReadonly && !rec.isLocked && monthlyRecords.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteMonth(rec.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                          title="Delete monthly record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* MODAL: RECORD NEW MONTH */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                  New Monthly Logistics Period
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Carry forward prior cumulative totals or start a blank log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRecordModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Period (YYYY-MM)
                  </label>
                  <input
                    type="text"
                    value={newMonthStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewMonthStr(val);
                      const match = val.match(/^(\d{4})-(\d{2})$/);
                      if (match) {
                        const y = parseInt(match[1], 10);
                        const m = parseInt(match[2], 10);
                        if (m >= 1 && m <= 12) {
                          const d = new Date(y, m - 1, 1);
                          setNewMonthName(
                            d.toLocaleString('en-US', { month: 'long', year: 'numeric' })
                          );
                        }
                      }
                    }}
                    placeholder="2026-10"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono font-semibold text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={newMonthName}
                    onChange={(e) => setNewMonthName(e.target.value)}
                    placeholder="October 2026"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-semibold text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Prefill Option
                </label>
                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                  <input
                    type="radio"
                    name="prefill"
                    checked={newMonthPrefill === 'copy_clear_actuals'}
                    onChange={() => setNewMonthPrefill('copy_clear_actuals')}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 block">
                      Carry forward previous totals &amp; reset this month (Recommended)
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Keeps all equipment, personnel, and material items with cumulative baselines.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                  <input
                    type="radio"
                    name="prefill"
                    checked={newMonthPrefill === 'copy_all'}
                    onChange={() => setNewMonthPrefill('copy_all')}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 block">
                      Copy all rows and values as-is
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
                  <input
                    type="radio"
                    name="prefill"
                    checked={newMonthPrefill === 'blank'}
                    onChange={() => setNewMonthPrefill('blank')}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 block">
                      Start blank month
                    </span>
                  </div>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={newMonthStatus}
                  onChange={(e) =>
                    setNewMonthStatus(e.target.value as 'Approved' | 'Submitted' | 'Draft')
                  }
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="Draft">Draft</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Approved">Approved</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  value={newMonthNotes}
                  onChange={(e) => setNewMonthNotes(e.target.value)}
                  placeholder="Notable supply, fuel, or weather events..."
                  rows={2}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsRecordModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateNewMonth}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 rounded-lg transition cursor-pointer"
              >
                Create Month
              </button>
            </div>
          </div>
        </div>
      )}

      <SubmittalConfirmModal dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />
    </div>
  );
}
