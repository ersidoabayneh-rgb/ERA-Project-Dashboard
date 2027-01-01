import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle,
  Save,
  SlidersHorizontal,
  RotateCcw,
  ShieldCheck,
  Lock,
  X,
  Search,
  BookOpen,
  AlertCircle
} from 'lucide-react';
import { Project, RiskItem, KpiAllocatedItem, User } from '../types';
import { getIntegratedKpiAllocated, buildKpiHierarchy } from '../data/defaultProject';
import { isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';

interface ScaleDefinition {
  level: number;
  label: string;
  shortMetric: string;
  description: string;
}

// International Standard Risk Scales aligned with ISO 31000:2018, PMI PMBOK, and FIDIC Highway Guidelines
const PROBABILITY_SCALE: ScaleDefinition[] = [
  {
    level: 1,
    label: 'Rare',
    shortMetric: '< 10% likelihood',
    description: 'Exceptional event; may occur only in extreme circumstances (> 10-year return or minimal chance during project life).'
  },
  {
    level: 2,
    label: 'Unlikely',
    shortMetric: '10% – 30% likelihood',
    description: 'Not expected under normal conditions, though possible once in 3–10 years or under unusual site constraints.'
  },
  {
    level: 3,
    label: 'Possible',
    shortMetric: '31% – 60% likelihood',
    description: 'Moderate chance; may occur occasionally (1–3 year frequency) or has occurred on comparable road corridors.'
  },
  {
    level: 4,
    label: 'Likely',
    shortMetric: '61% – 85% likelihood',
    description: 'High likelihood; expected to occur in most circumstances or seasonally during construction.'
  },
  {
    level: 5,
    label: 'Almost Certain',
    shortMetric: '> 85% likelihood',
    description: 'Expected to occur repeatedly or continuously on active work fronts unless proactive controls are enforced.'
  }
];

const IMPACT_SCALE: ScaleDefinition[] = [
  {
    level: 1,
    label: 'Negligible',
    shortMetric: '< 1% cost · < 1 wk delay',
    description: 'Minimal cost variance (< 1% contract sum), non-critical delay (< 1 week), or routine minor rework within tolerance.'
  },
  {
    level: 2,
    label: 'Minor',
    shortMetric: '1% – 3% cost · 1–4 wks',
    description: 'Limited cost impact (1%–3% contract sum), 1–4 weeks recoverable schedule slip, or localized remedial works.'
  },
  {
    level: 3,
    label: 'Moderate',
    shortMetric: '3% – 7% cost · 1–3 mos',
    description: 'Noticeable cost increase (3%–7%), 1–3 months critical path delay (potential EOT/VO), or section redesign.'
  },
  {
    level: 4,
    label: 'Major',
    shortMetric: '7% – 15% cost · 3–6 mos',
    description: 'Substantial cost overrun (7%–15%), 3–6 months major disruption (FIDIC Sub-Clause 8.4 claim), or major ROW/structural failure.'
  },
  {
    level: 5,
    label: 'Catastrophic',
    shortMetric: '> 15% cost · > 6 mos',
    description: 'Severe cost overrun (> 15% contract sum), > 6 months delay, safety fatality/irreversible environmental harm, or termination risk.'
  }
];

const getProbabilityScale = (val: number): ScaleDefinition =>
  PROBABILITY_SCALE.find(s => s.level === Number(val)) || PROBABILITY_SCALE[2];

const getImpactScale = (val: number): ScaleDefinition =>
  IMPACT_SCALE.find(s => s.level === Number(val)) || IMPACT_SCALE[2];

const DEFAULT_CATEGORIES = [
  'Right of Way',
  'Environmental',
  'Materials',
  'Technical',
  'Logistics',
  'Financial',
  'Other'
];

type RiskTab = 'register' | 'kpi' | 'scale';

interface ProjectRisksViewProps {
  project: Project;
  onUpdateRisks: (risks: RiskItem[]) => void;
  isReadonly?: boolean;
  onProjectUpdate?: (updates: Partial<Project>, logMsg: string) => void;
  currentUser?: User | null;
  standardRiskWeights?: Record<string, number>;
  onUpdateStandardRiskWeights?: (weights: Record<string, number>, summaryText?: string) => Promise<void> | void;
}

function getExposureMeta(score: number) {
  if (score >= 16) {
    return {
      label: 'Critical',
      textClass: 'text-rose-700 dark:text-rose-400',
      barClass: 'bg-rose-600'
    };
  }
  if (score >= 8) {
    return {
      label: 'Moderate',
      textClass: 'text-amber-700 dark:text-amber-400',
      barClass: 'bg-amber-500'
    };
  }
  return {
    label: 'Low',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    barClass: 'bg-emerald-600'
  };
}

function getG8SeverityMeta(score: number) {
  if (score > 75) return { label: 'High exposure', textClass: 'text-rose-700 dark:text-rose-400', barClass: 'bg-rose-600' };
  if (score > 50) return { label: 'Moderate exposure', textClass: 'text-amber-700 dark:text-amber-400', barClass: 'bg-amber-500' };
  return { label: 'Low exposure', textClass: 'text-emerald-700 dark:text-emerald-400', barClass: 'bg-emerald-600' };
}

export default function ProjectRisksView({
  project,
  onUpdateRisks,
  isReadonly = false,
  onProjectUpdate,
  currentUser,
  standardRiskWeights,
  onUpdateStandardRiskWeights
}: ProjectRisksViewProps) {
  const isMasterAdmin = isStrictMasterAdmin(currentUser);
  const risks = project.risks || [];

  // Primary workspace state
  const [activeTab, setActiveTab] = useState<RiskTab>('register');
  const [selectedCell, setSelectedCell] = useState<{ prob: number; imp: number } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // New Risk Form State
  const [newCategory, setNewCategory] = useState('Technical');
  const [newDescription, setNewDescription] = useState('');
  const [newProbability, setNewProbability] = useState<number>(3);
  const [newImpact, setNewImpact] = useState<number>(3);
  const [newMitigation, setNewMitigation] = useState('');
  const [newMitigationAction, setNewMitigationAction] = useState('');
  const [newStatus, setNewStatus] = useState<'Active' | 'Mitigated' | 'Retired'>('Active');
  const [formError, setFormError] = useState('');

  // Custom Categories
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [showAddCategoryInput, setShowAddCategoryInput] = useState(false);
  const [newCustomCategoryName, setNewCustomCategoryName] = useState('');

  const categories = useMemo(
    () =>
      Array.from(
        new Set([
          ...DEFAULT_CATEGORIES,
          ...risks.map(r => r.category).filter(Boolean),
          ...customCategories
        ])
      ),
    [risks, customCategories]
  );

  const handleAddCategory = (categoryName?: string) => {
    const targetName = (categoryName || newCustomCategoryName).trim();
    if (!targetName) return;
    if (!categories.includes(targetName)) {
      setCustomCategories(prev => [...prev, targetName]);
    }
    setNewCategory(targetName);
    setNewCustomCategoryName('');
    setShowAddCategoryInput(false);
  };

  const handleAddRisk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDescription.trim()) {
      setFormError('Enter a clear description of the road construction risk.');
      return;
    }
    if (!newMitigation.trim()) {
      setFormError('Define a mitigation or contingency plan.');
      return;
    }
    if (!newMitigationAction.trim()) {
      setFormError('Specify the next concrete mitigation action.');
      return;
    }

    const item: RiskItem = {
      id: 'risk_' + Date.now(),
      category: newCategory,
      description: newDescription.trim(),
      probability: newProbability,
      impact: newImpact,
      mitigation: newMitigation.trim(),
      mitigationAction: newMitigationAction.trim(),
      status: newStatus
    };

    onUpdateRisks([item, ...risks]);
    setNewDescription('');
    setNewMitigation('');
    setNewMitigationAction('');
    setNewProbability(3);
    setNewImpact(3);
    setNewStatus('Active');
    setFormError('');
    setIsFormOpen(false);
    setActiveTab('register');
  };

  const handleDeleteRisk = (id: string) => {
    onUpdateRisks(risks.filter(r => r.id !== id));
    setPendingDeleteId(null);
  };

  const handleUpdateField = (id: string, field: keyof RiskItem, value: string | number) => {
    onUpdateRisks(risks.map(r => (r.id === id ? { ...r, [field]: value } : r)));
  };

  // Filtered Risks (sorted highest exposure first for instant visibility)
  const filteredRisks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return risks
      .filter(r => {
        if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
        if (statusFilter !== 'All' && r.status !== statusFilter) return false;
        if (selectedCell && (r.probability !== selectedCell.prob || r.impact !== selectedCell.imp)) return false;
        if (!q) return true;
        return (
          (r.description || '').toLowerCase().includes(q) ||
          (r.category || '').toLowerCase().includes(q) ||
          (r.mitigation || '').toLowerCase().includes(q) ||
          (r.mitigationAction || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.probability * b.impact - a.probability * a.impact);
  }, [risks, categoryFilter, statusFilter, selectedCell, searchQuery]);

  // Summary Metrics (single source of truth — zero duplicates)
  const totalRisks = risks.length;
  const activeRisksCount = risks.filter(r => r.status === 'Active').length;
  const mitigatedRisksCount = risks.filter(r => r.status === 'Mitigated').length;
  const retiredRisksCount = risks.filter(r => r.status === 'Retired').length;

  const baseExposureScore = totalRisks > 0
    ? risks.reduce((sum, r) => sum + r.probability * r.impact, 0) / totalRisks
    : 0;

  const highestRiskItem = useMemo(
    () =>
      risks.length > 0
        ? [...risks].sort((a, b) => b.probability * b.impact - a.probability * a.impact)[0]
        : null,
    [risks]
  );

  // Dynamic Risk & KPI Integration (G8)
  const kpiList = useMemo(() => getIntegratedKpiAllocated(project), [project]);
  const g8Kpis = useMemo(() => kpiList.filter(k => k.goalId === 'G8'), [kpiList]);
  const G8_goal = useMemo(
    () => buildKpiHierarchy(project.contractType || 'DBB', project).find(g => g.id === 'G8'),
    [project]
  );
  const g8Subgroups = useMemo(() => G8_goal?.sscs || [], [G8_goal]);

  const sc84Kpi = g8Kpis.find(k => k.sscId === 'SC8.4' || k.itemId === 'RK-4');
  const isKpiOverridden = Boolean(sc84Kpi?.isOverridden);
  const kpiOverriddenValue = sc84Kpi?.alloc !== undefined ? sc84Kpi.alloc : 100;

  const totalExposureScore = isKpiOverridden ? (kpiOverriddenValue / 100) * 25 : baseExposureScore;
  const exposureMeta = getExposureMeta(totalExposureScore);

  // Override & Weightage Editor States
  const [showOverrideInput, setShowOverrideInput] = useState(false);
  const [tempOverrideValue, setTempOverrideValue] = useState<number>(totalExposureScore);
  const [isEditingWeights, setIsEditingWeights] = useState(false);
  const [tempWeights, setTempWeights] = useState<Record<string, number>>({});
  const [weightToast, setWeightToast] = useState<string | null>(null);

  useEffect(() => {
    setTempOverrideValue(totalExposureScore);
  }, [totalExposureScore]);

  useEffect(() => {
    if (!isEditingWeights) {
      const synced: Record<string, number> = {};
      g8Subgroups.forEach(ssc => {
        synced[ssc.id] = standardRiskWeights?.[ssc.id] ?? ssc.wt;
      });
      setTempWeights(synced);
    }
  }, [project.id, project.riskEvaluationWeights, project.kpiAllocated, standardRiskWeights, isEditingWeights, g8Subgroups]);

  const getSubgroupScore = (sscItems: KpiAllocatedItem[]) => {
    let earned = 0;
    let maxPossible = 0;
    sscItems.forEach(k => {
      if (k.naActive) return;
      const val = k.type === 'yn' ? (k.alloc >= k.max ? k.max : 0) : k.alloc;
      const wt = k.itemWt || 100;
      earned += val * (wt / 100);
      maxPossible += k.max * (wt / 100);
    });
    return maxPossible > 0 ? (earned / maxPossible) * 100 : 0;
  };

  const subgroupEvaluations = useMemo(
    () =>
      g8Subgroups.map(ssc => {
        const sscKpis: KpiAllocatedItem[] = ssc.items.map(
          it =>
            g8Kpis.find(k => k.itemId === it.id) || {
              goalId: 'G8',
              goalName: 'Risk Management',
              goalWt: 100,
              sscId: ssc.id,
              sscName: ssc.name,
              sscWt: ssc.wt,
              itemId: it.id,
              desc: it.desc,
              unit: it.unit,
              itemWt: it.wt,
              max: it.max,
              type: it.type,
              alloc: it.type === 'yn' ? it.max : it.max * 0.7,
              naActive: false,
              isOverridden: false
            }
        );
        return { ssc, sscKpis, score: getSubgroupScore(sscKpis) };
      }),
    [g8Subgroups, g8Kpis]
  );

  const totalConfiguredWeight = g8Subgroups.reduce((sum, ssc) => sum + (Number(ssc.wt) || 0), 0);
  const { earnedSum, maxPossibleSum } = subgroupEvaluations.reduce(
    (acc, { ssc, score }) => ({
      earnedSum: acc.earnedSum + score * (ssc.wt / 100),
      maxPossibleSum: acc.maxPossibleSum + 100 * (ssc.wt / 100)
    }),
    { earnedSum: 0, maxPossibleSum: 0 }
  );
  const g8Score = maxPossibleSum > 0 ? (earnedSum / maxPossibleSum) * 100 : 0;
  const g8Meta = getG8SeverityMeta(g8Score);

  // Draft Weightage Totals
  const draftWeightTotal = g8Subgroups.reduce((sum, ssc) => {
    const val = tempWeights[ssc.id] !== undefined ? Number(tempWeights[ssc.id]) : ssc.wt;
    return sum + (Number.isFinite(val) && val >= 0 ? val : 0);
  }, 0);
  const isDraftWeightValid = Math.abs(draftWeightTotal - 100) <= 0.05;
  const previewG8Score = (() => {
    let pEarned = 0;
    let pMax = 0;
    subgroupEvaluations.forEach(({ ssc, score }) => {
      const wt = tempWeights[ssc.id] !== undefined ? Math.max(0, Number(tempWeights[ssc.id]) || 0) : ssc.wt;
      pEarned += score * (wt / 100);
      pMax += 100 * (wt / 100);
    });
    return pMax > 0 ? (pEarned / pMax) * 100 : 0;
  })();

  const handleOpenWeightEditor = () => {
    if (!isMasterAdmin) return;
    const initial: Record<string, number> = {};
    g8Subgroups.forEach(ssc => {
      initial[ssc.id] = ssc.wt;
    });
    setTempWeights(initial);
    setWeightToast(null);
    setIsEditingWeights(true);
  };

  const handleNormalizeWeights = () => {
    if (!isMasterAdmin || g8Subgroups.length === 0) return;
    const sum = draftWeightTotal;
    const next: Record<string, number> = {};
    if (sum <= 0) {
      const equal = Number((100 / g8Subgroups.length).toFixed(2));
      let running = 0;
      g8Subgroups.forEach((ssc, idx) => {
        if (idx === g8Subgroups.length - 1) next[ssc.id] = Number((100 - running).toFixed(2));
        else {
          next[ssc.id] = equal;
          running += equal;
        }
      });
    } else {
      let running = 0;
      g8Subgroups.forEach((ssc, idx) => {
        const raw = Math.max(0, Number(tempWeights[ssc.id]) || 0);
        if (idx === g8Subgroups.length - 1) next[ssc.id] = Math.max(0, Number((100 - running).toFixed(2)));
        else {
          const scaled = Number(((raw / sum) * 100).toFixed(2));
          next[ssc.id] = scaled;
          running += scaled;
        }
      });
    }
    setTempWeights(next);
  };

  const handleResetDefaultWeights = () => {
    if (!isMasterAdmin || g8Subgroups.length === 0) return;
    const defaults: Record<string, number> = { 'SC8.1': 25, 'SC8.2': 25, 'SC8.3': 25, 'SC8.4': 25 };
    const next: Record<string, number> = {};
    const count = g8Subgroups.length;
    const fallbackEqual = Number((100 / count).toFixed(2));
    let running = 0;
    g8Subgroups.forEach((ssc, idx) => {
      if (count === 4 && defaults[ssc.id] !== undefined) next[ssc.id] = defaults[ssc.id];
      else if (idx === count - 1) next[ssc.id] = Number((100 - running).toFixed(2));
      else {
        next[ssc.id] = fallbackEqual;
        running += fallbackEqual;
      }
    });
    setTempWeights(next);
  };

  const handleSaveRiskWeights = async () => {
    if (!isMasterAdmin || !isDraftWeightValid) return;

    const cleanWeights: Record<string, number> = {};
    let running = 0;
    g8Subgroups.forEach((ssc, idx) => {
      const raw = Math.max(0, Number(tempWeights[ssc.id] ?? ssc.wt) || 0);
      if (idx === g8Subgroups.length - 1) {
        cleanWeights[ssc.id] = Math.max(0, Number((100 - running).toFixed(2)));
      } else {
        const rounded = Number(raw.toFixed(2));
        cleanWeights[ssc.id] = rounded;
        running += rounded;
      }
    });

    const summaryText = g8Subgroups.map(ssc => `${ssc.name}: ${cleanWeights[ssc.id]}%`).join(', ');

    if (onUpdateStandardRiskWeights) {
      await onUpdateStandardRiskWeights(cleanWeights, summaryText);
    } else if (onProjectUpdate) {
      const baseKpis = getIntegratedKpiAllocated(project);
      const updatedKpiAllocated = baseKpis.map(k =>
        k.goalId === 'G8' && cleanWeights[k.sscId] !== undefined
          ? { ...k, sscWt: cleanWeights[k.sscId] }
          : k
      );
      onProjectUpdate(
        {
          riskEvaluationWeights: {
            ...(project.riskEvaluationWeights || {}),
            ...cleanWeights
          },
          kpiAllocated: updatedKpiAllocated
        },
        `Master Admin updated standard risk evaluation weightages (${summaryText})`
      );
    }

    setIsEditingWeights(false);
    setWeightToast('Standard risk evaluation weightages saved and applied across all projects.');
    setTimeout(() => setWeightToast(null), 4000);
  };

  const handleClearKpiOverride = () => {
    if (!onProjectUpdate) return;
    const currentList = project.kpiAllocated ? [...project.kpiAllocated] : [];
    const updated = currentList.map(k =>
      k.sscId === 'SC8.4' || k.itemId === 'RK-4' ? { ...k, isOverridden: false } : k
    );
    onProjectUpdate({ kpiAllocated: updated }, 'Risk Index KPI override cleared, synced with register');
  };

  const handleSetRiskIndexOverride = (val: number) => {
    if (!onProjectUpdate) return;
    const targetKpiPercent = Math.min(100, Math.max(0, (val / 25) * 100));
    const currentList = project.kpiAllocated ? [...project.kpiAllocated] : [];
    const rk4Item = currentList.find(k => k.itemId === 'RK-4');

    const newKpiItem: KpiAllocatedItem = rk4Item
      ? { ...rk4Item, alloc: targetKpiPercent, isOverridden: true }
      : {
          goalId: 'G8',
          goalName: 'Risk Management',
          goalWt: 100,
          sscId: 'SC8.4',
          sscName: 'Project Risk Index',
          sscWt: 25,
          itemId: 'RK-4',
          desc: 'Project Risk Index score',
          unit: '%',
          itemWt: 100,
          max: 100,
          type: 'pct',
          alloc: targetKpiPercent,
          isOverridden: true,
          naActive: false
        };

    const existingIdx = currentList.findIndex(k => k.itemId === 'RK-4');
    if (existingIdx !== -1) currentList[existingIdx] = newKpiItem;
    else currentList.push(newKpiItem);

    onProjectUpdate(
      { kpiAllocated: currentList },
      `Project Risk Index overridden to ${val.toFixed(1)} (KPI ${targetKpiPercent.toFixed(0)}%)`
    );
    setShowOverrideInput(false);
  };

  const hasActiveFilters = Boolean(selectedCell || categoryFilter !== 'All' || statusFilter !== 'All' || searchQuery.trim());
  const clearAllFilters = () => {
    setSelectedCell(null);
    setCategoryFilter('All');
    setStatusFilter('All');
    setSearchQuery('');
  };

  const renderMatrixCell = (prob: number, imp: number) => {
    const count = risks.filter(r => r.probability === prob && r.impact === imp).length;
    const score = prob * imp;
    const isSelected = Boolean(selectedCell && selectedCell.prob === prob && selectedCell.imp === imp);

    const toneClass =
      score >= 16
        ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/35 dark:hover:bg-rose-950/55 border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300'
        : score >= 8
          ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/25 dark:hover:bg-amber-950/45 border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300'
          : 'bg-emerald-50/70 hover:bg-emerald-100/80 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-300';

    const countBadgeClass =
      score >= 16
        ? 'bg-rose-600 text-white'
        : score >= 8
          ? 'bg-amber-500 text-slate-950'
          : 'bg-emerald-600 text-white';

    return (
      <button
        key={`${prob}-${imp}`}
        type="button"
        aria-pressed={isSelected}
        aria-label={`Probability ${prob} (${getProbabilityScale(prob).label}), Impact ${imp} (${getImpactScale(imp).label}), Exposure ${score}, ${count} ${count === 1 ? 'risk' : 'risks'}`}
        onClick={() => setSelectedCell(isSelected ? null : { prob, imp })}
        className={`relative flex items-center justify-center h-11 w-full rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900 ${toneClass} ${
          isSelected ? 'ring-2 ring-blue-600 dark:ring-blue-400 ring-offset-1 dark:ring-offset-slate-900 z-10' : ''
        }`}
      >
        <span className="absolute top-1 left-1.5 text-[10px] font-mono tabular-nums opacity-70">
          {score}
        </span>
        {count > 0 && (
          <span className={`min-w-[20px] h-5 px-1 rounded-full inline-flex items-center justify-center text-[11px] font-mono tabular-nums font-bold ${countBadgeClass}`}>
            {count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div id="project-risks-view" className="space-y-5 text-slate-700 dark:text-slate-200">
      {/* Unified Header + 4-Column Hairline KPI Strip + Tabs */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Project Risks
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {project.name} · ISO 31000 &amp; FIDIC 5×5 hazard register
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Project risks sections"
              className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70"
            >
              {(
                [
                  { id: 'register', label: 'Register & Matrix' },
                  { id: 'kpi', label: 'G8 KPI & Weights' },
                  { id: 'scale', label: 'Rating Scale' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    activeTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {!isReadonly && (
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(prev => !prev);
                  setFormError('');
                }}
                aria-expanded={isFormOpen}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900"
              >
                {isFormOpen ? <X className="w-3.5 h-3.5" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{isFormOpen ? 'Close Form' : 'Register Risk'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Single Hairline 4-Metric Strip (zero duplicated scorecards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
          <div className="px-5 py-3 space-y-0.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active hazards</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {activeRisksCount}
              <span className="text-xs font-normal text-slate-400 ml-1">/ {totalRisks}</span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {mitigatedRisksCount} mitigated · {retiredRisksCount} retired
            </div>
          </div>

          <div className="px-5 py-3 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Risk index (SC8.4)</span>
              <span className={`font-medium ${exposureMeta.textClass}`}>{exposureMeta.label}</span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totalExposureScore.toFixed(1)}
              <span className="text-xs font-normal text-slate-400 ml-1">/ 25</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${exposureMeta.barClass}`}
                style={{ width: `${Math.min(100, (totalExposureScore / 25) * 100)}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isKpiOverridden ? 'Manual override active' : 'Mean P × I exposure'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('kpi')}
            className="px-5 py-3 text-left space-y-1 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>G8 risk score</span>
              <span className={`font-medium ${g8Meta.textClass}`}>{g8Meta.label}</span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {g8Score.toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Lower % indicates safer profile
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!highestRiskItem) return;
              setActiveTab('register');
              setSelectedCell({ prob: highestRiskItem.probability, imp: highestRiskItem.impact });
            }}
            disabled={!highestRiskItem}
            className="px-5 py-3 text-left space-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 disabled:hover:bg-transparent disabled:cursor-default transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">Highest threat</div>
            {highestRiskItem ? (
              <>
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className={`text-xl font-semibold ${getExposureMeta(highestRiskItem.probability * highestRiskItem.impact).textClass}`}>
                    {highestRiskItem.probability * highestRiskItem.impact}
                  </span>
                  <span className="text-xs font-sans font-medium text-slate-700 dark:text-slate-300 truncate">
                    {highestRiskItem.category}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {highestRiskItem.description}
                </div>
              </>
            ) : (
              <div className="text-sm font-medium text-slate-400 pt-1">No risks logged</div>
            )}
          </button>
        </div>
      </section>

      {/* Collapsible Register Risk Form */}
      {isFormOpen && !isReadonly && (
        <form
          onSubmit={handleAddRisk}
          aria-label="Register new project risk"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Register new project risk
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Score probability and impact using the ISO 31000 / FIDIC 1–5 scale.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Close form"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div role="alert" className="bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
            <div className="md:col-span-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="new-risk-category" className="font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddCategoryInput(prev => !prev)}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                >
                  + New category
                </button>
              </div>
              <select
                id="new-risk-category"
                value={newCategory}
                onChange={e => setNewCategory(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>

              {showAddCategoryInput && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    placeholder="e.g. Geotechnical"
                    aria-label="New custom category name"
                    value={newCustomCategoryName}
                    onChange={e => setNewCustomCategoryName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCategory();
                      }
                    }}
                    className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 px-2.5 py-1.5 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => handleAddCategory()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>

            <div className="md:col-span-8 space-y-1.5">
              <label htmlFor="new-risk-desc" className="font-medium text-slate-700 dark:text-slate-300">
                Risk description
              </label>
              <input
                id="new-risk-desc"
                type="text"
                placeholder="e.g. Seasonal flooding at KM 25+300 causing sub-base washout"
                value={newDescription}
                onChange={e => setNewDescription(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label htmlFor="new-risk-prob" className="font-medium text-slate-700 dark:text-slate-300">
                Probability (1–5)
              </label>
              <select
                id="new-risk-prob"
                value={newProbability}
                onChange={e => setNewProbability(parseInt(e.target.value, 10))}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {PROBABILITY_SCALE.map(s => (
                  <option key={s.level} value={s.level}>
                    {s.level} — {s.label} ({s.shortMetric})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label htmlFor="new-risk-imp" className="font-medium text-slate-700 dark:text-slate-300">
                Impact severity (1–5)
              </label>
              <select
                id="new-risk-imp"
                value={newImpact}
                onChange={e => setNewImpact(parseInt(e.target.value, 10))}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {IMPACT_SCALE.map(s => (
                  <option key={s.level} value={s.level}>
                    {s.level} — {s.label} ({s.shortMetric})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label htmlFor="new-risk-status" className="font-medium text-slate-700 dark:text-slate-300">
                Status
              </label>
              <select
                id="new-risk-status"
                value={newStatus}
                onChange={e => setNewStatus(e.target.value as 'Active' | 'Mitigated' | 'Retired')}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <option value="Active">Active (weight 1.0)</option>
                <option value="Mitigated">Mitigated (weight 0.5)</option>
                <option value="Retired">Retired (weight 0.0)</option>
              </select>
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label htmlFor="new-risk-mitigation" className="font-medium text-slate-700 dark:text-slate-300">
                Mitigation plan
              </label>
              <input
                id="new-risk-mitigation"
                type="text"
                placeholder="e.g. Construct permanent stone masonry revetment walls"
                value={newMitigation}
                onChange={e => setNewMitigation(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>

            <div className="md:col-span-6 space-y-1.5">
              <label htmlFor="new-risk-action" className="font-medium text-slate-700 dark:text-slate-300">
                Next action
              </label>
              <input
                id="new-risk-action"
                type="text"
                placeholder="e.g. Mobilize mason crew and start foundation excavation"
                value={newMitigationAction}
                onChange={e => setNewMitigationAction(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-lg text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
              Preview score: {newProbability} × {newImpact} ={' '}
              <strong className={getExposureMeta(newProbability * newImpact).textClass}>
                {newProbability * newImpact} ({getExposureMeta(newProbability * newImpact).label})
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                Save Risk
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 1: REGISTER & 5x5 MATRIX */}
      {activeTab === 'register' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: 5x5 Exposure Matrix */}
          <section className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  5×5 Exposure Matrix
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click any cell to filter the register.
                </p>
              </div>
              {selectedCell && (
                <button
                  type="button"
                  onClick={() => setSelectedCell(null)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Clear cell
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-stretch gap-2">
                <div className="flex flex-col justify-between items-center py-2 text-[11px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400 w-5 shrink-0">
                  <span>5</span>
                  <span>4</span>
                  <span>3</span>
                  <span>2</span>
                  <span>1</span>
                </div>
                <div className="flex-1 flex flex-col gap-1.5">
                  {[5, 4, 3, 2, 1].map(prob => (
                    <div key={prob} className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map(imp => renderMatrixCell(prob, imp))}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pl-7 text-[11px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400">
                <span className="flex-1 text-center">1</span>
                <span className="flex-1 text-center">2</span>
                <span className="flex-1 text-center">3</span>
                <span className="flex-1 text-center">4</span>
                <span className="flex-1 text-center">5</span>
              </div>
              <div className="text-center text-[11px] text-slate-500 dark:text-slate-400 pl-7">
                Impact Severity (horizontal) · Probability (vertical)
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
                Low (1–7)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                Moderate (8–15)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" aria-hidden="true" />
                Critical (16–25)
              </span>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('scale')}
              className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View 1–5 Rating Definitions</span>
            </button>
          </section>

          {/* Right: Searchable Risk Register */}
          <section className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* Toolbar */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  Risk Register ({filteredRisks.length} of {totalRisks})
                </h3>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Reset all filters
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search description, category, or mitigation..."
                    aria-label="Search risk register"
                    className="w-full pl-8 pr-7 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <option value="All">All categories</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <option value="All">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Mitigated">Mitigated</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>

              {selectedCell && (
                <div className="text-xs text-blue-700 dark:text-blue-300 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span>
                    Matrix filter: P={selectedCell.prob} ({getProbabilityScale(selectedCell.prob).label}) × I={selectedCell.imp} ({getImpactScale(selectedCell.imp).label}) = {selectedCell.prob * selectedCell.imp}
                  </span>
                </div>
              )}
            </div>

            {/* Risk List (unboxed hairline rows — easy to scan & edit) */}
            {filteredRisks.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {totalRisks === 0 ? 'No risks registered yet' : 'No risks match the active filters'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {totalRisks === 0
                    ? 'Add construction hazards to track exposure and feed the G8 KPI.'
                    : 'Try clearing the search query, dropdowns, or selected matrix cell.'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="mt-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRisks.map(r => {
                  const score = r.probability * r.impact;
                  const meta = getExposureMeta(score);
                  const isConfirmingDelete = pendingDeleteId === r.id;

                  return (
                    <div key={r.id} className="p-5 space-y-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                      {/* Row Header: Score + Category + Status + Delete */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1 min-w-[220px] space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className={`font-mono tabular-nums font-semibold ${meta.textClass}`}>
                              {score} / 25 · {meta.label}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                            {isReadonly ? (
                              <span className="text-slate-600 dark:text-slate-400 font-medium">{r.category}</span>
                            ) : (
                              <select
                                value={r.category}
                                onChange={e => handleUpdateField(r.id, 'category', e.target.value)}
                                aria-label={`Category for risk ${r.description}`}
                                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-0.5 text-xs text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                              >
                                {categories.map(cat => (
                                  <option key={cat} value={cat}>{cat}</option>
                                ))}
                              </select>
                            )}
                          </div>

                          {isReadonly ? (
                            <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                              {r.description}
                            </h4>
                          ) : (
                            <input
                              type="text"
                              value={r.description}
                              aria-label="Risk description"
                              onChange={e => handleUpdateField(r.id, 'description', e.target.value)}
                              className="w-full text-sm font-medium text-slate-900 dark:text-slate-100 bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 rounded-md px-2 py-1 -mx-2 outline-none transition-colors"
                            />
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isReadonly ? (
                            <span
                              className={`text-xs font-medium ${
                                r.status === 'Active'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : r.status === 'Mitigated'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {r.status}
                            </span>
                          ) : (
                            <>
                              <select
                                value={r.status}
                                aria-label={`Status for risk ${r.description}`}
                                onChange={e => handleUpdateField(r.id, 'status', e.target.value)}
                                className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                  r.status === 'Active'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/35 dark:text-rose-300 dark:border-rose-900/60'
                                    : r.status === 'Mitigated'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900/60'
                                      : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                }`}
                              >
                                <option value="Active">Active (1.0)</option>
                                <option value="Mitigated">Mitigated (0.5)</option>
                                <option value="Retired">Retired (0.0)</option>
                              </select>

                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRisk(r.id)}
                                    className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteId(r.id)}
                                  aria-label={`Delete risk ${r.description}`}
                                  title="Delete risk"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Row Details: Probability, Impact, Mitigation Plan, Next Action */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs pt-1">
                        <div className="lg:col-span-3 space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Probability</span>
                          {isReadonly ? (
                            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {r.probability} — {getProbabilityScale(r.probability).label}
                            </span>
                          ) : (
                            <select
                              value={r.probability}
                              aria-label="Probability rating"
                              onChange={e => handleUpdateField(r.id, 'probability', parseInt(e.target.value, 10))}
                              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              {PROBABILITY_SCALE.map(s => (
                                <option key={s.level} value={s.level}>
                                  {s.level} — {s.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="lg:col-span-3 space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Impact</span>
                          {isReadonly ? (
                            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {r.impact} — {getImpactScale(r.impact).label}
                            </span>
                          ) : (
                            <select
                              value={r.impact}
                              aria-label="Impact severity rating"
                              onChange={e => handleUpdateField(r.id, 'impact', parseInt(e.target.value, 10))}
                              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              {IMPACT_SCALE.map(s => (
                                <option key={s.level} value={s.level}>
                                  {s.level} — {s.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="lg:col-span-3 space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Mitigation plan</span>
                          {isReadonly ? (
                            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{r.mitigation || '—'}</p>
                          ) : (
                            <input
                              type="text"
                              value={r.mitigation}
                              aria-label="Mitigation plan"
                              onChange={e => handleUpdateField(r.id, 'mitigation', e.target.value)}
                              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            />
                          )}
                        </div>

                        <div className="lg:col-span-3 space-y-1">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Next action</span>
                          {isReadonly ? (
                            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{r.mitigationAction || '—'}</p>
                          ) : (
                            <input
                              type="text"
                              value={r.mitigationAction || ''}
                              aria-label="Next mitigation action"
                              placeholder="Define action..."
                              onChange={e => handleUpdateField(r.id, 'mitigationAction', e.target.value)}
                              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: G8 KPI & WEIGHTAGE CALIBRATION */}
      {activeTab === 'kpi' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                ERA Risk Management KPI (Group G8)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isKpiOverridden
                  ? `SC8.4 Risk Index manually overridden to ${totalExposureScore.toFixed(1)} / 25 (KPI ${kpiOverriddenValue.toFixed(0)}%).`
                  : `Synchronized live with registered hazards (mean exposure ${baseExposureScore.toFixed(1)} / 25).`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isKpiOverridden && !isReadonly && (
                <button
                  type="button"
                  onClick={handleClearKpiOverride}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
                >
                  Clear override &amp; sync
                </button>
              )}

              {!isReadonly && (
                <button
                  type="button"
                  onClick={() => setShowOverrideInput(prev => !prev)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {showOverrideInput ? 'Hide override' : 'Manual override'}
                </button>
              )}

              {isMasterAdmin ? (
                <button
                  type="button"
                  onClick={() => (isEditingWeights ? setIsEditingWeights(false) : handleOpenWeightEditor())}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isEditingWeights
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEditingWeights ? 'Close weights' : 'Adjust weights'}</span>
                </button>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 px-2">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Weights managed by Master Admin
                </span>
              )}
            </div>
          </div>

          {weightToast && (
            <div className="mx-6 mt-4 px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{weightToast}</span>
              </div>
              <button type="button" onClick={() => setWeightToast(null)} aria-label="Dismiss message" className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Manual SC8.4 Override Drawer */}
          {showOverrideInput && !isReadonly && (
            <div className="px-6 py-4 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Override mean risk exposure (0–25)
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Maps linearly to SC8.4 KPI ({((tempOverrideValue / 25) * 100).toFixed(0)}%).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step={0.1}
                    aria-label="Manual mean risk exposure"
                    value={tempOverrideValue}
                    onChange={e => setTempOverrideValue(Math.min(25, Math.max(0, parseFloat(e.target.value) || 0)))}
                    className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleSetRiskIndexOverride(tempOverrideValue)}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer"
                  >
                    Apply override
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-slate-500">
                <span>0</span>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={0.1}
                  aria-label="Manual mean risk exposure slider"
                  value={tempOverrideValue}
                  onChange={e => setTempOverrideValue(parseFloat(e.target.value))}
                  className="flex-1 accent-blue-600 cursor-pointer"
                />
                <span>25</span>
              </div>
            </div>
          )}

          {/* Master Admin Weightage Editor */}
          {isMasterAdmin && isEditingWeights && (
            <div className="px-6 py-5 bg-slate-50/70 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Standard Weightages (All Projects)</span>
                </div>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                  <span className={isDraftWeightValid ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                    Total: {draftWeightTotal.toFixed(1)}% / 100%
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="text-blue-600 dark:text-blue-400 font-semibold">
                    Preview G8: {previewG8Score.toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {subgroupEvaluations.map(({ ssc, score }) => {
                  const draftWt = tempWeights[ssc.id] !== undefined ? tempWeights[ssc.id] : ssc.wt;
                  const safeWt = Number.isFinite(draftWt) && draftWt >= 0 ? draftWt : 0;
                  const previewContribution = draftWeightTotal > 0 ? score * (safeWt / draftWeightTotal) : 0;
                  return (
                    <div key={`wt-${ssc.id}`} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{ssc.id} · {ssc.name}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">{previewContribution.toFixed(1)} pts</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          aria-label={`${ssc.name} weight percentage`}
                          value={draftWt}
                          onChange={e => {
                            const parsed = parseFloat(e.target.value);
                            setTempWeights(prev => ({ ...prev, [ssc.id]: Number.isNaN(parsed) ? 0 : Math.min(100, Math.max(0, parsed)) }));
                          }}
                          className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-xs text-center"
                        />
                        <span className="text-xs text-slate-500">%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={0.5}
                          aria-label={`${ssc.name} weight slider`}
                          value={safeWt}
                          onChange={e => setTempWeights(prev => ({ ...prev, [ssc.id]: parseFloat(e.target.value) || 0 }))}
                          className="flex-1 accent-blue-600 cursor-pointer"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleResetDefaultWeights}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset (25% each)
                </button>
                {!isDraftWeightValid && (
                  <button
                    type="button"
                    onClick={handleNormalizeWeights}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-medium cursor-pointer"
                  >
                    Normalize to 100%
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingWeights(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!isDraftWeightValid}
                  onClick={handleSaveRiskWeights}
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  Save weights
                </button>
              </div>
            </div>
          )}

          {/* 4-Column Hairline Subgroup Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
            {subgroupEvaluations.map(({ ssc, score: sscScore }) => {
              const weightedContribution = totalConfiguredWeight > 0 ? sscScore * (ssc.wt / totalConfiguredWeight) : 0;
              const sev = getG8SeverityMeta(sscScore);
              return (
                <div key={ssc.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {ssc.id}: {ssc.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      Wt {ssc.wt}%
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                    <span className={`text-2xl font-semibold ${sev.textClass}`}>{sscScore.toFixed(0)}%</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{weightedContribution.toFixed(1)} pts</span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full ${sev.barClass}`} style={{ width: `${Math.min(100, Math.max(0, sscScore))}%` }} />
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                    {ssc.items.map(it => {
                      const foundKpi = g8Kpis.find(k => k.itemId === it.id);
                      const itemScore = foundKpi
                        ? foundKpi.type === 'yn'
                          ? foundKpi.alloc >= foundKpi.max ? 100 : 0
                          : foundKpi.alloc
                        : 70;
                      const itemSev = getG8SeverityMeta(itemScore);
                      return (
                        <div key={it.id} className="flex items-start justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-400 leading-snug">
                            <span className="font-mono text-slate-400 mr-1">{it.id}</span>
                            {it.desc}
                          </span>
                          <span className={`font-mono tabular-nums font-medium shrink-0 ${itemSev.textClass}`}>
                            {itemScore.toFixed(0)}%{foundKpi?.isOverridden ? ' (OR)' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: ISO 31000 / PMI / FIDIC RATING SCALE GUIDE */}
      {activeTab === 'scale' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                ISO 31000, PMI &amp; FIDIC Rating Scales
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Exposure score equals Probability (1–5) multiplied by Impact Severity (1–5).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Back to register
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
            <div className="p-6 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Probability scale (likelihood)
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {PROBABILITY_SCALE.map(s => (
                  <div key={`p-${s.level}`} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 w-5 shrink-0 pt-0.5">
                      {s.level}
                    </span>
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {s.label}
                        <span className="font-mono font-normal text-slate-500 dark:text-slate-400 ml-2">
                          {s.shortMetric}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{s.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Impact severity scale (cost, delay &amp; safety)
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {IMPACT_SCALE.map(s => (
                  <div key={`i-${s.level}`} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 w-5 shrink-0 pt-0.5">
                      {s.level}
                    </span>
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {s.label}
                        <span className="font-mono font-normal text-slate-500 dark:text-slate-400 ml-2">
                          {s.shortMetric}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{s.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
