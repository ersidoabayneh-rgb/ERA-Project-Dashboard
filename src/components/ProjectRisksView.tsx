import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  AlertTriangle, 
  Plus, 
  Trash2, 
  ShieldAlert, 
  CheckCircle, 
  XCircle, 
  Activity, 
  TrendingUp, 
  HelpCircle, 
  Save, 
  Info,
  ChevronDown,
  Filter,
  RefreshCw,
  AlertCircle,
  SlidersHorizontal,
  RotateCcw,
  ShieldCheck,
  Lock,
  X,
  BookOpen,
  ChevronUp
} from 'lucide-react';
import { Project, RiskItem, KpiAllocatedItem, User } from '../types';
import { getIntegratedKpiAllocated, buildKpiHierarchy } from '../data/defaultProject';
import { isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';

interface ScaleDefinition {
  level: number;
  label: string;
  shortMetric: string;
  description: string;
  badgeClass: string;
}

// International Standard Risk Scales aligned with ISO 31000:2018, PMI PMBOK, and FIDIC Highway Construction Guidelines
const PROBABILITY_SCALE: ScaleDefinition[] = [
  {
    level: 1,
    label: 'Rare',
    shortMetric: '< 10% likelihood',
    description: 'Exceptional event; may occur only in extreme circumstances (> 10-year return or minimal chance during project life).',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60'
  },
  {
    level: 2,
    label: 'Unlikely',
    shortMetric: '10% – 30% likelihood',
    description: 'Not expected under normal conditions, though possible once in 3–10 years or under unusual site constraints.',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/30 dark:text-teal-300 dark:border-teal-800/60'
  },
  {
    level: 3,
    label: 'Possible',
    shortMetric: '31% – 60% likelihood',
    description: 'Moderate chance; may occur occasionally (1–3 year frequency) or has occurred on comparable road corridors.',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60'
  },
  {
    level: 4,
    label: 'Likely',
    shortMetric: '61% – 85% likelihood',
    description: 'High likelihood; expected to occur in most circumstances or seasonally during construction.',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-300 dark:border-orange-800/60'
  },
  {
    level: 5,
    label: 'Almost Certain',
    shortMetric: '> 85% likelihood',
    description: 'Expected to occur repeatedly or continuously on active work fronts unless proactive controls are enforced.',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/60'
  }
];

const IMPACT_SCALE: ScaleDefinition[] = [
  {
    level: 1,
    label: 'Negligible',
    shortMetric: '< 1% cost · < 1 wk delay',
    description: 'Minimal cost variance (< 1% contract sum), non-critical delay (< 1 week), or routine minor rework within tolerance.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60'
  },
  {
    level: 2,
    label: 'Minor',
    shortMetric: '1% – 3% cost · 1–4 wks',
    description: 'Limited cost impact (1%–3% contract sum), 1–4 weeks recoverable schedule slip, or localized remedial works.',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/30 dark:text-teal-300 dark:border-teal-800/60'
  },
  {
    level: 3,
    label: 'Moderate',
    shortMetric: '3% – 7% cost · 1–3 mos',
    description: 'Noticeable cost increase (3%–7%), 1–3 months critical path delay (potential EOT/VO), or section redesign.',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60'
  },
  {
    level: 4,
    label: 'Major',
    shortMetric: '7% – 15% cost · 3–6 mos',
    description: 'Substantial cost overrun (7%–15%), 3–6 months major disruption (FIDIC Sub-Clause 8.4 claim), or major ROW/structural failure.',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-300 dark:border-orange-800/60'
  },
  {
    level: 5,
    label: 'Catastrophic',
    shortMetric: '> 15% cost · > 6 mos',
    description: 'Severe cost overrun (> 15% contract sum), > 6 months delay, safety fatality/irreversible environmental harm, or termination risk.',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/60'
  }
];

const getProbabilityScale = (val: number): ScaleDefinition =>
  PROBABILITY_SCALE.find(s => s.level === Number(val)) || PROBABILITY_SCALE[2];

const getImpactScale = (val: number): ScaleDefinition =>
  IMPACT_SCALE.find(s => s.level === Number(val)) || IMPACT_SCALE[2];

interface ProjectRisksViewProps {
  project: Project;
  onUpdateRisks: (risks: RiskItem[]) => void;
  isReadonly?: boolean;
  onProjectUpdate?: (updates: Partial<Project>, logMsg: string) => void;
  currentUser?: User | null;
  standardRiskWeights?: Record<string, number>;
  onUpdateStandardRiskWeights?: (weights: Record<string, number>, summaryText?: string) => Promise<void> | void;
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
  const hasHighValueRisk = risks.some(r => r.status === 'Active' && (r.probability * r.impact) >= 15);

  // Matrix and Form states
  const [selectedCell, setSelectedCell] = useState<{ prob: number; imp: number } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [showScaleGuide, setShowScaleGuide] = useState(true);

  // New Risk Form State
  const [newCategory, setNewCategory] = useState('Technical');
  const [newDescription, setNewDescription] = useState('');
  const [newProbability, setNewProbability] = useState<number>(3);
  const [newImpact, setNewImpact] = useState<number>(3);
  const [newMitigation, setNewMitigation] = useState('');
  const [newMitigationAction, setNewMitigationAction] = useState('');
  const [newStatus, setNewStatus] = useState<'Active' | 'Mitigated' | 'Retired'>('Active');
  const [formError, setFormError] = useState('');

  // Custom Categories & Management
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [showAddCategoryInput, setShowAddCategoryInput] = useState(false);
  const [newCustomCategoryName, setNewCustomCategoryName] = useState('');

  // Base & Dynamic Categories list
  const defaultCategories = ['Right of Way', 'Environmental', 'Materials', 'Technical', 'Logistics', 'Financial', 'Other'];
  const categories = Array.from(new Set([
    ...defaultCategories,
    ...risks.map(r => r.category).filter(Boolean),
    ...customCategories
  ]));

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

  // Add field handler
  const handleAddRisk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDescription.trim()) {
      setFormError('Please enter a description for the road construction risk.');
      return;
    }
    if (!newMitigation.trim()) {
      setFormError('Please define a mitigation or contingency plan.');
      return;
    }
    if (!newMitigationAction.trim()) {
      setFormError('Please define a specific mitigation action or status update.');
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

    const updatedRisks = [item, ...risks];
    onUpdateRisks(updatedRisks);

    // Reset Form
    setNewDescription('');
    setNewMitigation('');
    setNewMitigationAction('');
    setNewProbability(3);
    setNewImpact(3);
    setFormError('');
    setIsFormOpen(false);
  };

  // Delete risk handler
  const handleDeleteRisk = (id: string) => {
    const updated = risks.filter(r => r.id !== id);
    onUpdateRisks(updated);
  };

  // Inline update handler
  const handleUpdateField = (id: string, field: keyof RiskItem, value: any) => {
    const updated = risks.map(r => {
      if (r.id === id) {
        return { ...r, [field]: value };
      }
      return r;
    });
    onUpdateRisks(updated);
  };

  // Risk exposure helper
  const getExposureLevel = (score: number) => {
    if (score >= 16) return { label: 'Critical', color: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/50' };
    if (score >= 8) return { label: 'Moderate', color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40' };
    return { label: 'Low', color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200' };
  };

  // Filtered Risks list
  const filteredRisks = risks.filter(r => {
    if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
    if (statusFilter !== 'All' && r.status !== statusFilter) return false;
    if (selectedCell) {
      if (r.probability !== selectedCell.prob || r.impact !== selectedCell.imp) return false;
    }
    return true;
  });

  // Calculate Aggregates
  const totalRisks = risks.length;
  const activeRisksCount = risks.filter(r => r.status === 'Active').length;
  const mitigatedRisksCount = risks.filter(r => r.status === 'Mitigated').length;
  const retiredRisksCount = risks.filter(r => r.status === 'Retired').length;

  // Dynamic Risk & KPI Integration
  const kpiList = getIntegratedKpiAllocated(project);
  const g8Kpis = kpiList.filter(k => k.goalId === 'G8');

  // Find dynamic G8 subcriteria (subgroups) from buildKpiHierarchy to keep correct names, weights, and items
  const G8_goal = buildKpiHierarchy(project.contractType || 'DBB', project).find(g => g.id === 'G8');
  const g8Subgroups = G8_goal ? G8_goal.sscs : [];

  // Let's check if the Project Risk Index subgroup (SC8.4) has been overridden
  const sc84Kpi = g8Kpis.find(k => k.sscId === 'SC8.4' || k.itemId === 'RK-4');
  const isKpiOverridden = sc84Kpi?.isOverridden || false;
  const kpiOverriddenValue = sc84Kpi?.alloc !== undefined ? sc84Kpi.alloc : 100;

  // Base Mean Risk Exposure score computed directly from the risks
  const baseExposureScore = totalRisks > 0
    ? (risks.reduce((sum, r) => sum + r.probability * r.impact, 0) / totalRisks)
    : 0;

  // If KPI is overridden, the index should be mapped back: index = (KPI score / 100) * 25
  const totalExposureScore = isKpiOverridden 
    ? (kpiOverriddenValue / 100) * 25
    : baseExposureScore;

  const averageExposure = totalRisks > 0 
    ? (risks.reduce((sum, r) => sum + r.probability * r.impact, 0) / totalRisks).toFixed(2) 
    : '0.00';

  const highestRiskItem = risks.length > 0
    ? [...risks].sort((a, b) => (b.probability * b.impact) - (a.probability * a.impact))[0]
    : null;

  // Override States
  const [showOverrideInput, setShowOverrideInput] = useState(false);
  const [tempOverrideValue, setTempOverrideValue] = useState<number>(totalExposureScore);

  // Master Admin Risk Evaluation Weightages Editor State
  const [isEditingWeights, setIsEditingWeights] = useState(false);
  const [tempWeights, setTempWeights] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    g8Subgroups.forEach(ssc => {
      initial[ssc.id] = ssc.wt;
    });
    return initial;
  });
  const [weightToast, setWeightToast] = useState<string | null>(null);

  React.useEffect(() => {
    setTempOverrideValue(totalExposureScore);
  }, [totalExposureScore]);

  React.useEffect(() => {
    if (!isEditingWeights) {
      const synced: Record<string, number> = {};
      g8Subgroups.forEach(ssc => {
        synced[ssc.id] = standardRiskWeights?.[ssc.id] ?? ssc.wt;
      });
      setTempWeights(synced);
    }
  }, [project.id, project.riskEvaluationWeights, project.kpiAllocated, standardRiskWeights, isEditingWeights]);

  const getSubgroupScore = (sscId: string, sscItems: any[]) => {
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

  // Compute live subgroup scores & weighted G8 score
  const subgroupEvaluations = g8Subgroups.map(ssc => {
    const sscKpis = ssc.items.map(it => g8Kpis.find(k => k.itemId === it.id) || {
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
    });
    const score = getSubgroupScore(ssc.id, sscKpis);
    return { ssc, sscKpis, score };
  });

  const totalConfiguredWeight = g8Subgroups.reduce((sum, ssc) => sum + (Number(ssc.wt) || 0), 0);
  let earnedSum = 0;
  let maxPossibleSum = 0;
  subgroupEvaluations.forEach(({ ssc, score }) => {
    earnedSum += score * (ssc.wt / 100);
    maxPossibleSum += 100 * (ssc.wt / 100);
  });
  const g8Score = maxPossibleSum > 0 ? (earnedSum / maxPossibleSum) * 100 : 0;

  // Draft Weightage Totals & Live Preview Calculation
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
        if (idx === g8Subgroups.length - 1) {
          next[ssc.id] = Number((100 - running).toFixed(2));
        } else {
          next[ssc.id] = equal;
          running += equal;
        }
      });
    } else {
      let running = 0;
      g8Subgroups.forEach((ssc, idx) => {
        const raw = Math.max(0, Number(tempWeights[ssc.id]) || 0);
        if (idx === g8Subgroups.length - 1) {
          next[ssc.id] = Math.max(0, Number((100 - running).toFixed(2)));
        } else {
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
    const defaults: Record<string, number> = {
      'SC8.1': 25,
      'SC8.2': 25,
      'SC8.3': 25,
      'SC8.4': 25
    };
    const next: Record<string, number> = {};
    const count = g8Subgroups.length;
    const fallbackEqual = Number((100 / count).toFixed(2));
    let running = 0;
    g8Subgroups.forEach((ssc, idx) => {
      if (count === 4 && defaults[ssc.id] !== undefined) {
        next[ssc.id] = defaults[ssc.id];
      } else if (idx === count - 1) {
        next[ssc.id] = Number((100 - running).toFixed(2));
      } else {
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

    const summaryText = g8Subgroups
      .map(ssc => `${ssc.name}: ${cleanWeights[ssc.id]}%`)
      .join(', ');

    if (onUpdateStandardRiskWeights) {
      await onUpdateStandardRiskWeights(cleanWeights, summaryText);
    } else if (onProjectUpdate) {
      const baseKpis = getIntegratedKpiAllocated(project);
      const updatedKpiAllocated = baseKpis.map(k => {
        if (k.goalId === 'G8' && cleanWeights[k.sscId] !== undefined) {
          return {
            ...k,
            sscWt: cleanWeights[k.sscId]
          };
        }
        return k;
      });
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
    setWeightToast('Standard risk evaluation parameter weightages saved and applied across all projects.');
    setTimeout(() => setWeightToast(null), 4000);
  };

  // Auxiliary counts for KPI subgroup detail displays
  const totalHigh = risks.filter(r => r.probability * r.impact >= 8).length;
  const addressedHigh = risks.filter(r => r.probability * r.impact >= 8 && (r.status === 'Mitigated' || r.status === 'Retired' || r.mitigation.trim().length > 0)).length;
  const mitigatedOrRetired = risks.filter(r => r.status === 'Mitigated' || r.status === 'Retired').length;

  // SC8.2 Risk Escalation Calculation (Converted to 100% Scale)
  // Formula: SC8.2 = (Average Severity Index / 25) * 100%
  const sc82Weightage = g8Subgroups.find(ssc => ssc.id === 'SC8.2')?.wt || 25;
  const meanSeverityNum = totalRisks > 0 ? (risks.reduce((sum, r) => sum + r.probability * r.impact, 0) / totalRisks) : 0;
  const sc82RiskEscalation = (meanSeverityNum / 25) * 100;

  // SC8.3 Mitigation Calculation (Converted to 100% Scale)
  // Formula: SC8.3 = (Sum of Status Values / Total Number of Hazards) * 100%
  // Status Values: Retired = 0, Mitigated = 0.5, Active = 1.0
  const getStatusVal = (status: string) => {
    if (status === 'Retired') return 0;
    if (status === 'Mitigated') return 0.5;
    return 1.0; // Active
  };
  const sc83Weightage = g8Subgroups.find(ssc => ssc.id === 'SC8.3')?.wt || 25;
  const sumStatusValues = risks.reduce((sum, r) => sum + getStatusVal(r.status), 0);
  const totalHazardsDenom = totalRisks > 0 ? totalRisks : 1;
  const sc83Mitigation = totalRisks > 0 
    ? Math.min(100, Math.max(0, (sumStatusValues / totalHazardsDenom) * 100))
    : 0;

  // Bidirectional Synchronization Handlers
  const handleClearKpiOverride = () => {
    if (!onProjectUpdate) return;
    const currentList = project.kpiAllocated ? [...project.kpiAllocated] : [];
    const updated = currentList.map(k => {
      if (k.sscId === 'SC8.4' || k.itemId === 'RK-4') {
        return {
          ...k,
          isOverridden: false
        };
      }
      return k;
    });
    onProjectUpdate({ kpiAllocated: updated }, 'Risk Index KPI override cleared, synchronized with active risks register');
  };

  const handleSetRiskIndexOverride = (val: number) => {
    if (!onProjectUpdate) return;
    const targetKpiPercent = Math.min(100, Math.max(0, (val / 25) * 100));
    
    // Find if we already have RK-4 in kpiAllocated
    const currentList = project.kpiAllocated ? [...project.kpiAllocated] : [];
    const rk4Item = currentList.find(k => k.itemId === 'RK-4');
    
    const newKpiItem: KpiAllocatedItem = rk4Item ? {
      ...rk4Item,
      alloc: targetKpiPercent,
      isOverridden: true
    } : {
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
    if (existingIdx !== -1) {
      currentList[existingIdx] = newKpiItem;
    } else {
      currentList.push(newKpiItem);
    }
    
    onProjectUpdate({ kpiAllocated: currentList }, `Project Risk Index overridden to ${val} (KPI score set to ${targetKpiPercent}%)`);
  };

  // Render 5x5 Matrix Cell
  const renderMatrixCell = (prob: number, imp: number) => {
    const cellRisks = risks.filter(r => r.probability === prob && r.impact === imp);
    const count = cellRisks.length;
    const score = prob * imp;
    
    let cellBg = 'bg-slate-50 dark:bg-slate-800 border-slate-100 dark:border-slate-700/60';
    let isSelected = selectedCell && selectedCell.prob === prob && selectedCell.imp === imp;

    if (score >= 16) {
      cellBg = 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/20 dark:hover:bg-rose-950/35 text-rose-700 dark:text-rose-400 border-rose-200/50 dark:border-rose-900/30';
    } else if (score >= 8) {
      cellBg = 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/15 dark:hover:bg-amber-950/25 text-amber-700 dark:text-amber-400 border-amber-200/50 dark:border-amber-900/30';
    } else {
      cellBg = 'bg-emerald-50/50 hover:bg-emerald-100/70 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400 border-emerald-200/40 dark:border-emerald-900/20';
    }

    return (
      <button
        key={`${prob}-${imp}`}
        onClick={() => {
          if (isSelected) {
            setSelectedCell(null);
          } else {
            setSelectedCell({ prob, imp });
          }
        }}
        className={`relative flex flex-col items-center justify-center h-12 w-full rounded-xl border text-xs font-bold transition-all duration-150 ${cellBg} ${
          isSelected ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900 scale-[1.03] z-10 shadow-md' : 'shadow-2xs'
        }`}
        title={`Probability: ${prob} (${getProbabilityScale(prob).label}, ${getProbabilityScale(prob).shortMetric}), Impact: ${imp} (${getImpactScale(imp).label}) | Exposure: ${score} | ${count} Risks`}
      >
        <span className="text-[9px] text-slate-400/85 block absolute top-1 left-1.5 font-mono">
          {score}
        </span>
        {count > 0 ? (
          <div className="flex items-center justify-center">
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shadow-xs ${
              score >= 16 
                ? 'bg-rose-600 text-white' 
                : score >= 8 
                  ? 'bg-amber-500 text-slate-950' 
                  : 'bg-emerald-600 text-white'
            }`}>
              {count}
            </span>
          </div>
        ) : (
          <span className="opacity-0 hover:opacity-30 text-[9px] text-slate-400 font-mono">
            0
          </span>
        )}
      </button>
    );
  };

  return (
    <div id="project-risks-view" className="space-y-6">
      
      {/* Project Risk Profile & Road Construction Hazards Dashboard Widget */}
      <div className="bg-white dark:bg-slate-850 border border-slate-100 dark:border-slate-800 p-6 rounded-3xl shadow-sm flex flex-col xl:flex-row items-center justify-between gap-6">
        <div className="flex items-start gap-4 flex-1">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-2xl shrink-0">
            <AlertTriangle className="w-6 h-6 animate-pulse" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black text-slate-850 dark:text-zinc-150 uppercase tracking-wide">
                Project Risk Profile & Road Construction Hazards
              </h2>
              <span className="text-[9px] font-black uppercase tracking-wide bg-rose-50 text-rose-600 px-2 py-0.5 rounded border border-rose-100 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900/50">
                Live Audit
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-normal max-w-2xl">
              Calculates dynamic exposures across active geotechnical soil issues, Right-of-Way utilities obstruction, community quarry disputes, monsoon drainage failures, and import bitumen inflation.
            </p>
          </div>
        </div>

        {/* Dynamic Risk Metrics Summary block */}
        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-6 w-full xl:w-auto shrink-0 xl:border-l xl:border-slate-100 xl:dark:border-slate-800 xl:pl-6">
          <div className="space-y-0.5 min-w-[70px]">
            <span className="text-[9px] text-slate-400 font-mono uppercase block">Active Risks</span>
            <span className="text-lg font-black font-mono text-slate-850 dark:text-white">
              {activeRisksCount} <span className="text-xs text-slate-400 font-medium">/ {totalRisks}</span>
            </span>
          </div>

          <div className="space-y-0.5 min-w-[90px]">
            <span className="text-[9px] text-slate-400 font-mono uppercase block">Exposure Index</span>
            <span className={`text-lg font-black font-mono ${
              totalExposureScore > 18.75 
                ? 'text-rose-500' 
                : totalExposureScore > 12.5 
                  ? 'text-amber-500' 
                  : 'text-emerald-500'
            }`}>
              {totalExposureScore.toFixed(2)}
            </span>
          </div>

          <div className="space-y-0.5 min-w-[80px]">
            <span className="text-[9px] text-slate-400 font-mono uppercase block">Mean Severity</span>
            <span className="text-lg font-black font-mono text-slate-850 dark:text-white">
              {averageExposure} <span className="text-xs text-slate-400 font-medium">/ 25</span>
            </span>
          </div>

          {!isReadonly && (
            <button
              onClick={() => setIsFormOpen(!isFormOpen)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2 px-4 rounded-xl flex items-center gap-1.5 transition duration-150 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {isFormOpen ? 'Hide Form' : 'Register Project Risk'}
            </button>
          )}
        </div>
      </div>

      {/* Aggregated Scorecards Deck */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Active Hazards */}
        <div className="bg-white dark:bg-slate-850 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono uppercase block tracking-wider">Active Hazards</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black font-mono text-slate-850 dark:text-white">{activeRisksCount}</span>
              <span className="text-xs text-slate-400">of {totalRisks} total</span>
            </div>
          </div>
          <div className="mt-2 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-medium">
            <span>Mitigated: {mitigatedRisksCount}</span>
            <span>Retired: {retiredRisksCount}</span>
          </div>
        </div>

        {/* Card 2: Project Risk Index */}
        <div className="bg-white dark:bg-slate-850 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono uppercase block tracking-wider">Project Risk Index (SC8.4)</span>
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-black font-mono ${
                totalExposureScore > 18.75 
                  ? 'text-rose-500' 
                  : totalExposureScore > 12.5 
                    ? 'text-amber-500' 
                    : 'text-emerald-500'
              }`}>{totalExposureScore.toFixed(2)}</span>
              <span className="text-[10px] font-bold text-slate-400">Exposure Sum</span>
            </div>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-2.5 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              whileInView={{ width: `${Math.min(100, (totalExposureScore / 25) * 100)}%` }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className={`h-full rounded-full ${
                totalExposureScore > 18.75 
                  ? 'bg-rose-500' 
                  : totalExposureScore > 12.5 
                    ? 'bg-amber-500' 
                    : 'bg-emerald-500'
              }`}
            />
          </div>
        </div>

        {/* Card 5: Mean Risk Exposure */}
        <div className="bg-white dark:bg-slate-850 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono uppercase block tracking-wider">Mean Risk Exposure</span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black font-mono text-slate-850 dark:text-white">{averageExposure}</span>
              <span className="text-xs text-slate-400">out of 25 max</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-2">
            Average severity index of all recorded project vulnerabilities.
          </p>
        </div>

        {/* Card 6: Primary Critical Threat */}
        <div className="bg-white dark:bg-slate-850 p-4 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm flex flex-col justify-between">
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400 font-mono uppercase block tracking-wider">Primary Critical Threat</span>
            {highestRiskItem ? (
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[9px] font-black uppercase tracking-wide bg-rose-50 text-rose-600 px-1.5 py-0.5 rounded border border-rose-100 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900/50">
                    Exp: {highestRiskItem.probability * highestRiskItem.impact}
                  </span>
                  <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 truncate">
                    {highestRiskItem.category}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-1 font-medium">
                  {highestRiskItem.description}
                </p>
              </div>
            ) : (
              <p className="text-xs font-bold text-slate-400">None logged</p>
            )}
          </div>
        </div>
      </section>

      {/* ERA Integrated KPI Audit Card for Risk Management (G8) */}
      <section className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-200 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-500" />
              ERA Key Performance Indicators (G8 Integration)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              The Risk Management KPI (G8) is dynamically linked with your registered construction hazard logs, mitigation plans, and risk indices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
            {isMasterAdmin ? (
              <button
                type="button"
                onClick={() => (isEditingWeights ? setIsEditingWeights(false) : handleOpenWeightEditor())}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isEditingWeights
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-850 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                }`}
                title="Master Admin: Adjust standard parameter weights across all projects for Risk Register, Risk Escalation, Mitigation, and Project Risk Index"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{isEditingWeights ? 'Close Weightage Calibration' : 'Adjust Standard Weightages'}</span>
              </button>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 px-2.5 py-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Standard parameter weights managed by Master Admin for all projects</span>
              </span>
            )}

            <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-800 p-3 px-5 rounded-xl flex items-center gap-4">
              <div className="relative flex items-center justify-center">
                <div className={`w-11 h-11 rounded-full border-4 ${
                  g8Score <= 50 ? 'border-emerald-500 text-emerald-500' : g8Score <= 75 ? 'border-amber-500 text-amber-500' : 'border-rose-500 text-rose-500'
                } flex items-center justify-center text-xs font-black font-mono tabular-nums ${
                  hasHighValueRisk 
                    ? 'animate-[pulse_1.8s_infinite] shadow-[0_0_12px_rgba(239,68,68,0.4)] dark:shadow-[0_0_12px_rgba(239,68,68,0.2)] bg-rose-500/5' 
                    : ''
                }`}>
                  {g8Score.toFixed(2)}%
                </div>
              </div>
              <div>
                <span className="text-[9px] text-slate-400 font-mono uppercase block leading-none mb-1">G8 Audit Score</span>
                <span className="text-sm font-black text-slate-800 dark:text-white font-mono tabular-nums">
                  {g8Score.toFixed(2)}% <span className={`text-xs font-sans font-semibold ${
                    g8Score <= 50 ? 'text-emerald-500' : g8Score <= 75 ? 'text-amber-500' : 'text-rose-500'
                  }`}>Completeness</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {weightToast && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{weightToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setWeightToast(null)}
              className="text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Master Admin Weightage Calibration Panel */}
        {isMasterAdmin && isEditingWeights && (
          <div className="bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    Master Admin — Standard Risk Evaluation Weightages
                  </h4>
                  <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                  <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    All Projects Standard (Group G8)
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adjust the standard percentage weightage of Risk Register, Risk Escalation, Mitigation, and Project Risk Index across all projects. Weights must total 100% before saving.
                </p>
              </div>

              <div className="flex items-center gap-5 shrink-0 font-mono tabular-nums">
                <div className="text-right">
                  <div className="text-[10px] font-sans font-bold text-slate-400 uppercase tracking-wide">Total Weight</div>
                  <div className={`text-base font-black ${
                    isDraftWeightValid
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}>
                    {draftWeightTotal.toFixed(1)}% / 100%
                  </div>
                </div>
                <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
                <div className="text-right">
                  <div className="text-[10px] font-sans font-bold text-slate-400 uppercase tracking-wide">Preview G8 Score</div>
                  <div className="text-base font-black text-blue-600 dark:text-blue-400">
                    {previewG8Score.toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {subgroupEvaluations.map(({ ssc, score }) => {
                const draftWt = tempWeights[ssc.id] !== undefined ? tempWeights[ssc.id] : ssc.wt;
                const safeWt = Number.isFinite(draftWt) && draftWt >= 0 ? draftWt : 0;
                const previewContribution = draftWeightTotal > 0 ? (score * (safeWt / draftWeightTotal)) : 0;
                return (
                  <div
                    key={`weight-editor-${ssc.id}`}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono font-bold text-slate-400 uppercase">{ssc.id}</div>
                        <div className="text-xs font-black text-slate-900 dark:text-white leading-snug">
                          {ssc.name}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">
                        Score: {score.toFixed(0)}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={draftWt}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          const clamped = Number.isNaN(parsed) ? 0 : Math.min(100, Math.max(0, parsed));
                          setTempWeights(prev => ({ ...prev, [ssc.id]: clamped }));
                        }}
                        aria-label={`${ssc.name} weightage percentage`}
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-850 text-slate-900 dark:text-white font-mono tabular-nums text-xs font-black text-center outline-none focus:border-blue-500"
                      />
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">%</span>
                      <span className="ml-auto text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {previewContribution.toFixed(1)} pts
                      </span>
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={safeWt}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setTempWeights(prev => ({ ...prev, [ssc.id]: val }));
                      }}
                      aria-label={`${ssc.name} weightage slider`}
                      className="w-full accent-blue-600 h-1.5 bg-slate-200 dark:bg-slate-750 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold">
                {isDraftWeightValid ? (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Total weightage equals 100%. Ready to apply as the standard across all projects.
                  </span>
                ) : (
                  <span className="text-rose-600 dark:text-rose-400 font-bold">
                    {draftWeightTotal < 100
                      ? `Remaining ${(100 - draftWeightTotal).toFixed(1)}% to reach 100%. Adjust values or click Auto-Normalize.`
                      : `Exceeds 100% by ${(draftWeightTotal - 100).toFixed(1)}%. Reduce values or click Auto-Normalize.`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetDefaultWeights}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Default (25%)</span>
                </button>

                {!isDraftWeightValid && (
                  <button
                    type="button"
                    onClick={handleNormalizeWeights}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition"
                  >
                    Auto-Normalize to 100%
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsEditingWeights(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={!isDraftWeightValid}
                  onClick={handleSaveRiskWeights}
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-black flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Weightages</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bidirectional Integration Control Board */}
        <div className="bg-white dark:bg-slate-850 p-4 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isKpiOverridden ? 'bg-amber-400' : 'bg-emerald-400'} opacity-75`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${isKpiOverridden ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
              </span>
              <div className="text-xs font-bold text-slate-750 dark:text-zinc-200">
                {isKpiOverridden ? (
                  <span>
                    Project Risk Index is <span className="text-amber-500 font-extrabold">OVERRIDDEN</span> to <span className="font-mono text-sm">{totalExposureScore}</span> (KPI: {kpiOverriddenValue}%)
                  </span>
                ) : (
                  <span>
                    Project Risk Index is <span className="text-emerald-500 font-extrabold">DYNAMICALLY CALIBRATED</span> (Active Sum: <span className="font-mono text-sm">{baseExposureScore}</span>)
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {isKpiOverridden && (
                <button
                  type="button"
                  onClick={handleClearKpiOverride}
                  className="text-[10px] font-extrabold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 px-2.5 py-1.5 rounded-xl transition cursor-pointer shadow-3xs"
                >
                  Clear KPI Override & Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowOverrideInput(!showOverrideInput)}
                className="text-[10px] font-extrabold bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 rounded-xl transition cursor-pointer shadow-3xs"
              >
                {showOverrideInput ? 'Hide Adjustments' : 'Override Risk Index Manually'}
              </button>
            </div>
          </div>

          {showOverrideInput && (
            <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200/60 dark:border-slate-800/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wide">Adjust Mean Risk Exposure (0 - 25)</span>
                  <p className="text-[9px] text-slate-400">
                    A value of 0 results in 0% KPI weightage, and 25 results in 100% weightage. Moving this slider changes both the Project Risk Index and the G8 score directly.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.1"
                    value={tempOverrideValue}
                    onChange={(e) => setTempOverrideValue(Math.min(25, Math.max(0, parseFloat(e.target.value) || 0)))}
                    className="w-16 bg-white dark:bg-slate-850 font-mono font-bold text-center border border-slate-250 dark:border-slate-700 p-1 rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleSetRiskIndexOverride(tempOverrideValue)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold px-3 py-1.5 rounded-lg transition"
                  >
                    Apply Override
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] font-extrabold text-slate-400">0</span>
                <input
                  type="range"
                  min="0"
                  max="25"
                  step="0.1"
                  value={tempOverrideValue}
                  onChange={(e) => setTempOverrideValue(parseFloat(e.target.value))}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 dark:bg-slate-750 rounded-lg appearance-none cursor-pointer"
                />
                <span className="font-mono text-[10px] font-extrabold text-slate-400">25</span>
              </div>
              <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400/90 bg-amber-500/5 p-2 rounded-lg border border-amber-200/20">
                💡 Direct KPI mapped score: <span className="font-mono">{((tempOverrideValue / 25) * 100).toFixed(0)}%</span> (This will instantly write back and update subgroup <span className="font-mono font-extrabold">SC8.4</span> on the KPI sheet).
              </p>
            </div>
          )}
        </div>

        {/* Dynamic G8 Subgroup Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {subgroupEvaluations.map(({ ssc, score: sscScore }) => {
            const weightedContribution = totalConfiguredWeight > 0 ? (sscScore * (ssc.wt / totalConfiguredWeight)) : 0;

            return (
              <div key={ssc.id} className="bg-white dark:bg-slate-850 p-4 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-black text-slate-800 dark:text-zinc-200 uppercase tracking-wide">
                      {ssc.id}: {ssc.name}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-500 dark:text-slate-400">
                      Wt: {ssc.wt}%
                    </span>
                  </div>
                  
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-xl font-black font-mono tabular-nums ${
                        sscScore <= 50 ? 'text-emerald-500' : sscScore <= 75 ? 'text-amber-500' : 'text-rose-500'
                      }`}>
                        {sscScore.toFixed(0)}%
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">Sub-Score</span>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {weightedContribution.toFixed(1)} pts
                    </span>
                  </div>
                  
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-1 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${sscScore}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className={`h-full rounded-full ${
                        sscScore <= 50 ? 'bg-emerald-500' : sscScore <= 75 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                    />
                  </div>
                </div>

                {/* Subcriteria items/indicators details */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40 space-y-1 text-[10px]">
                  {ssc.items.map(it => {
                    const foundKpi = g8Kpis.find(k => k.itemId === it.id);
                    const isItemOverridden = foundKpi?.isOverridden;
                    const itemScore = foundKpi ? (foundKpi.type === 'yn' ? (foundKpi.alloc >= foundKpi.max ? 100 : 0) : foundKpi.alloc) : 70;
                    return (
                      <div key={it.id} className="flex items-start justify-between gap-2 py-0.5">
                        <span className="text-slate-500 dark:text-slate-400 font-medium line-clamp-2" title={it.desc}>
                          <span className="font-mono font-bold text-slate-400 dark:text-slate-500 mr-1">{it.id}:</span>
                          {it.desc}
                        </span>
                        <span className="font-mono tabular-nums font-bold shrink-0 flex items-center gap-1">
                          <span className={itemScore <= 50 ? 'text-emerald-500' : itemScore <= 75 ? 'text-amber-500' : 'text-rose-500'}>
                            {itemScore.toFixed(0)}%
                          </span>
                          {isItemOverridden && (
                            <span className="bg-blue-100 dark:bg-blue-900/45 text-blue-600 dark:text-blue-400 text-[8px] font-extrabold px-1 rounded-sm uppercase tracking-tight scale-90" title="Overridden on KPI sheet">
                              OR
                            </span>
                          )}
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

      {/* Form Overlay / Collapse */}
      <AnimatePresence>
        {isFormOpen && !isReadonly && (
          <motion.form
            onSubmit={handleAddRisk}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="bg-white dark:bg-slate-850 border border-slate-150 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-4 overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-850 dark:text-zinc-150 flex items-center gap-1">
                <AlertTriangle className="w-4 h-4 text-amber-500 animate-bounce" />
                Road Construction Hazard Registration Form
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>

            {formError && (
              <div className="bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/50 rounded-xl p-3 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs font-semibold">
              <div className="md:col-span-3 space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wide">Hazard Category</label>
                  <button
                    type="button"
                    onClick={() => setShowAddCategoryInput(!showAddCategoryInput)}
                    className="text-[10px] text-blue-600 dark:text-blue-400 font-extrabold hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Category
                  </button>
                </div>
                <select
                  value={newCategory}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setShowAddCategoryInput(true);
                    } else {
                      setNewCategory(e.target.value);
                    }
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none text-xs"
                >
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  <option value="__ADD_NEW__">+ Add Custom Category...</option>
                </select>

                {showAddCategoryInput && (
                  <div className="mt-2 p-2.5 bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-xl space-y-1.5 shadow-2xs">
                    <span className="text-[9px] font-extrabold text-blue-700 dark:text-blue-300 uppercase tracking-wider block">
                      New Hazard Category Name
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="e.g., Geotechnical, Hydrological"
                        value={newCustomCategoryName}
                        onChange={(e) => setNewCustomCategoryName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCategory();
                          }
                        }}
                        className="w-full text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 rounded-lg text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-500"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleAddCategory()}
                        className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg shrink-0 transition cursor-pointer"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowAddCategoryInput(false); setNewCustomCategoryName(''); }}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs px-1 font-bold cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-9 space-y-1">
                <label className="text-[10px] text-slate-400 uppercase tracking-wide">Vulnerability / Description</label>
                <input
                  type="text"
                  placeholder="e.g., Seasonal monsoon river flooding at KM 25+300 causing washout of sub-base works."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none"
                />
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="text-[10px] text-slate-400 uppercase tracking-wide">Probability (1–5 ISO/PMI Scale)</label>
                <select
                  value={newProbability}
                  onChange={(e) => setNewProbability(parseInt(e.target.value, 10))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none font-mono"
                >
                  {PROBABILITY_SCALE.map(s => (
                    <option key={s.level} value={s.level}>
                      {s.level} — {s.label} ({s.shortMetric})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <label className="text-[10px] text-slate-400 uppercase tracking-wide">Impact Severity (1–5 ISO/FIDIC Scale)</label>
                <select
                  value={newImpact}
                  onChange={(e) => setNewImpact(parseInt(e.target.value, 10))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none font-mono"
                >
                  {IMPACT_SCALE.map(s => (
                    <option key={s.level} value={s.level}>
                      {s.level} — {s.label} ({s.shortMetric})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-[10px] text-slate-400 uppercase tracking-wide">Mitigation Protocol / Plan</label>
                <input
                  type="text"
                  placeholder="e.g., Construct permanent stone masonry revetment walls and elevate asphalt grade early."
                  value={newMitigation}
                  onChange={(e) => setNewMitigation(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none"
                />
              </div>

              <div className="md:col-span-3 space-y-1">
                <label className="text-[10px] text-slate-400 uppercase tracking-wide">Mitigation Action</label>
                <input
                  type="text"
                  placeholder="e.g., Mobilize mason team & execute revetment foundation works."
                  value={newMitigationAction}
                  onChange={(e) => setNewMitigationAction(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-2 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none"
                />
              </div>

              <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <label className="text-[10px] text-slate-400 uppercase tracking-wide">Status:</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as any)}
                    className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-705 py-1.5 px-3 rounded-xl text-slate-700 dark:text-slate-300 font-bold outline-none"
                  >
                    <option value="Active">Active (1.0)</option>
                    <option value="Mitigated">Mitigated (0.5)</option>
                    <option value="Retired">Retired (0.0)</option>
                  </select>
                </div>
                {(() => {
                  const previewScore = newProbability * newImpact;
                  const exp = getExposureLevel(previewScore);
                  return (
                    <span className={`text-[10px] font-mono font-extrabold px-2.5 py-1 rounded-lg border ${exp.color}`}>
                      Calculated Risk Exposure: {newProbability} × {newImpact} = {previewScore} ({exp.label})
                    </span>
                  );
                })()}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-1.5 px-4 rounded-xl text-xs transition duration-150"
              >
                Commit Hazard Log
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Interactive 5x5 Heatmap Grid and Filter Toolbar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* Risk Matrix Section */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-850 border border-slate-100 dark:border-slate-800 p-5 rounded-3xl shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-850 dark:text-zinc-150 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-blue-500" />
              5x5 Contractual Risk Exposure Matrix
            </h3>
            {selectedCell && (
              <button
                onClick={() => setSelectedCell(null)}
                className="text-[9px] font-black uppercase bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-1 transition"
              >
                <RefreshCw className="w-3 h-3" />
                Reset Filter
              </button>
            )}
          </div>

          <div className="flex flex-col space-y-1">
            
            {/* The Heatmap Grid */}
            <div className="flex">
              {/* Y Axis Label (Probability) */}
              <div className="w-8 flex flex-col justify-between items-center text-[10px] font-bold text-slate-400 font-mono py-1 pr-1 border-r border-slate-100 dark:border-slate-800 mr-2">
                <span className="text-[8px] transform -rotate-90 origin-center text-slate-350 dark:text-slate-500 uppercase tracking-widest my-auto block whitespace-nowrap h-0">
                  PROBABILITY
                </span>
                <span>5</span>
                <span>4</span>
                <span>3</span>
                <span>2</span>
                <span>1</span>
              </div>

              {/* Grid content */}
              <div className="flex-1 flex flex-col gap-1.5">
                {[5, 4, 3, 2, 1].map(prob => (
                  <div key={prob} className="flex gap-1.5">
                    {[1, 2, 3, 4, 5].map(imp => renderMatrixCell(prob, imp))}
                  </div>
                ))}
              </div>
            </div>

            {/* X Axis labels */}
            <div className="flex">
              <div className="w-8 mr-2" /> {/* alignment spacer */}
              <div className="flex-1 flex justify-between font-mono font-bold text-slate-400 text-[10px] pt-1">
                <span className="w-full text-center">1</span>
                <span className="w-full text-center">2</span>
                <span className="w-full text-center">3</span>
                <span className="w-full text-center">4</span>
                <span className="w-full text-center">5</span>
              </div>
            </div>
            <div className="flex">
              <div className="w-8 mr-2" />
              <span className="flex-1 text-center text-[8px] text-slate-350 dark:text-slate-500 font-bold uppercase tracking-widest mt-1">
                IMPACT SEVERITY
              </span>
            </div>
          </div>

          {/* Color Key Guide */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-3 flex justify-between items-center text-[9px] font-bold font-mono text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-emerald-500/20 border border-emerald-300" />
              Low (1-7)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-amber-500/20 border border-amber-300" />
              Moderate (8-15)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded bg-rose-500/20 border border-rose-300" />
              Critical (16-25)
            </span>
          </div>
        </div>

        {/* Filters and List view of Risks */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-850 border border-slate-100 dark:border-slate-800 p-5 rounded-3xl shadow-sm space-y-4 flex flex-col justify-between">
          
          <div className="space-y-4">
            {/* Filter toolbar */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-850 dark:text-zinc-150 flex items-center gap-1.5">
                <Filter className="w-4 h-4 text-blue-500" />
                Road Construction Hazards Log ({filteredRisks.length})
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowScaleGuide(prev => !prev)}
                  className={`text-[10px] font-extrabold py-1 px-2.5 rounded-lg border transition flex items-center gap-1 cursor-pointer ${
                    showScaleGuide
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
                      : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                  title="Show or hide ISO 31000 / PMI / FIDIC Probability & Impact scale definitions"
                >
                  <BookOpen className="w-3 h-3" />
                  <span>{showScaleGuide ? 'Hide Scale Guide' : 'Scale Guide (1–5)'}</span>
                  {showScaleGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>

                {/* Category select */}
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setShowAddCategoryInput(true);
                      if (!isFormOpen && !isReadonly) setIsFormOpen(true);
                    } else {
                      setCategoryFilter(e.target.value);
                    }
                  }}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[10px] font-extrabold rounded-lg text-slate-600 dark:text-slate-300 outline-none"
                >
                  <option value="All">All Categories ({categories.length})</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  {!isReadonly && <option value="__ADD_NEW__">+ Add Custom Category...</option>}
                </select>

                {!isReadonly && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCategoryInput(true);
                      if (!isFormOpen) setIsFormOpen(true);
                    }}
                    className="bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 text-[10px] font-extrabold py-1 px-2.5 rounded-lg transition flex items-center gap-1 cursor-pointer shadow-3xs"
                    title="Add a new risk category"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Category</span>
                  </button>
                )}

                {/* Status select */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[10px] font-extrabold rounded-lg text-slate-600 dark:text-slate-300 outline-none"
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Mitigated">Mitigated</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>
            </div>

            {/* International Standard Probability & Impact Scale Definitions (ISO 31000 / PMI / FIDIC) */}
            {showScaleGuide && (
              <div className="bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                    International Standard Rating Scale (ISO 31000 / PMI / FIDIC Highway Guidelines)
                  </span>
                  <span className="text-[9px] font-semibold text-slate-400">
                    Exposure Score = Probability (1–5) × Impact (1–5)
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Probability 1-5 Scale */}
                  <div className="space-y-1">
                    <div className="text-[9px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                      Probability Scale (Likelihood of Occurrence)
                    </div>
                    <div className="space-y-1">
                      {PROBABILITY_SCALE.map(s => (
                        <div key={`p-guide-${s.level}`} className="flex items-start gap-2 text-[10px] bg-white dark:bg-slate-950/60 border border-slate-150 dark:border-slate-800 rounded-lg px-2 py-1">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-black border shrink-0 text-[9px] ${s.badgeClass}`}>
                            {s.level}
                          </span>
                          <div className="min-w-0 leading-snug">
                            <span className="font-extrabold text-slate-800 dark:text-slate-100">{s.label}</span>
                            <span className="text-slate-400 font-mono text-[9px] ml-1">({s.shortMetric})</span>
                            <p className="text-[9.5px] text-slate-500 dark:text-slate-400">{s.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Impact 1-5 Scale */}
                  <div className="space-y-1">
                    <div className="text-[9px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      Impact Severity Scale (Cost, Schedule, Safety &amp; Quality)
                    </div>
                    <div className="space-y-1">
                      {IMPACT_SCALE.map(s => (
                        <div key={`i-guide-${s.level}`} className="flex items-start gap-2 text-[10px] bg-white dark:bg-slate-950/60 border border-slate-150 dark:border-slate-800 rounded-lg px-2 py-1">
                          <span className={`px-1.5 py-0.5 rounded font-mono font-black border shrink-0 text-[9px] ${s.badgeClass}`}>
                            {s.level}
                          </span>
                          <div className="min-w-0 leading-snug">
                            <span className="font-extrabold text-slate-800 dark:text-slate-100">{s.label}</span>
                            <span className="text-slate-400 font-mono text-[9px] ml-1">({s.shortMetric})</span>
                            <p className="text-[9.5px] text-slate-500 dark:text-slate-400">{s.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selectedCell && (
              <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/50 rounded-xl p-2 px-3 text-[10px] font-extrabold text-blue-600 dark:text-blue-400 flex justify-between items-center gap-2">
                <span>
                  Filtering Matrix cell: Probability = {selectedCell.prob} ({getProbabilityScale(selectedCell.prob).label} · {getProbabilityScale(selectedCell.prob).shortMetric}) &amp; Impact = {selectedCell.imp} ({getImpactScale(selectedCell.imp).label}) · Exposure: {selectedCell.prob * selectedCell.imp}
                </span>
                <button
                  onClick={() => setSelectedCell(null)}
                  className="bg-blue-100 hover:bg-blue-200 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 px-1.5 py-0.5 rounded shrink-0"
                >
                  Reset Filter
                </button>
              </div>
            )}

            {/* List container */}
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
              {filteredRisks.length === 0 ? (
                <div className="text-center py-12 text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                  <Info className="w-8 h-8 mx-auto opacity-40 mb-2" />
                  <p className="text-xs font-bold uppercase tracking-wider">No corresponding hazards found</p>
                  <p className="text-[10px] text-slate-400 mt-1">Refine your matrix selection or category filters.</p>
                </div>
              ) : (
                filteredRisks.map((r, rIdx) => {
                  const score = r.probability * r.impact;
                  const expMeta = getExposureLevel(score);
                  return (
                    <div 
                      key={`risk-card-${r.id}-${rIdx}`} 
                      className="border border-slate-100 dark:border-slate-800/80 p-3.5 rounded-2xl space-y-2 hover:bg-slate-50/50 dark:hover:bg-slate-900/10 transition"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            {isReadonly ? (
                              <span className="text-[9px] font-mono font-bold text-slate-400 uppercase">
                                {r.category}
                              </span>
                            ) : (
                              <select
                                value={r.category}
                                onChange={(e) => {
                                  if (e.target.value === '__ADD_NEW__') {
                                    setShowAddCategoryInput(true);
                                    if (!isFormOpen) setIsFormOpen(true);
                                  } else {
                                    handleUpdateField(r.id, 'category', e.target.value);
                                  }
                                }}
                                className="text-[9px] font-mono font-extrabold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-blue-500 uppercase"
                              >
                                {categories.map(cat => (
                                  <option key={cat} value={cat}>{cat}</option>
                                ))}
                                <option value="__ADD_NEW__">+ Add Category...</option>
                              </select>
                            )}
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold border font-mono ${expMeta.color}`}>
                              Exposure: {score} ({expMeta.label})
                            </span>
                          </div>
                          
                          {/* Description field (Editable if not readonly) */}
                          {isReadonly ? (
                            <h4 className="text-xs font-black text-slate-800 dark:text-slate-100 leading-normal">
                              {r.description}
                            </h4>
                          ) : (
                            <input
                              type="text"
                              value={r.description}
                              onChange={(e) => handleUpdateField(r.id, 'description', e.target.value)}
                              className="text-xs font-black text-slate-800 dark:text-slate-100 bg-transparent border-none w-full outline-none focus:bg-slate-100/55 dark:focus:bg-slate-800/60 p-0.5 rounded"
                            />
                          )}
                        </div>

                        {/* Status Select Badge */}
                        {isReadonly ? (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            r.status === 'Active' 
                              ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/20' 
                              : r.status === 'Mitigated'
                                ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/20'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                          }`}>
                            {r.status === 'Active' ? 'Active (1)' : r.status === 'Mitigated' ? 'Mitigated (0.5)' : 'Retired (0)'}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={r.status}
                              onChange={(e) => handleUpdateField(r.id, 'status', e.target.value)}
                              className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-lg outline-none border ${
                                r.status === 'Active'
                                  ? 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/20'
                                  : r.status === 'Mitigated'
                                    ? 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/20'
                                    : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800'
                              }`}
                            >
                              <option value="Active">Active (1.0)</option>
                              <option value="Mitigated">Mitigated (0.5)</option>
                              <option value="Retired">Retired (0.0)</option>
                            </select>
                            
                            <button
                              onClick={() => handleDeleteRisk(r.id)}
                              className="p-1 hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-350 hover:text-rose-600 rounded transition"
                              title="Delete risk log"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Mitigation / Matrix Score adjustments */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        
                        <div className="md:col-span-6 flex flex-col gap-0.5 min-w-0">
                          <span className="text-[8px] text-slate-400 font-mono uppercase tracking-wide">Mitigation Protocol</span>
                          {isReadonly ? (
                            <p className="text-slate-700 dark:text-slate-300 font-medium">
                              {r.mitigation}
                            </p>
                          ) : (
                            <input
                              type="text"
                              value={r.mitigation}
                              onChange={(e) => handleUpdateField(r.id, 'mitigation', e.target.value)}
                              className="bg-transparent border-none text-slate-700 dark:text-slate-300 font-bold w-full outline-none focus:bg-slate-100/55 dark:focus:bg-slate-800/60 p-0.5 rounded"
                            />
                          )}
                        </div>

                        <div className="md:col-span-6 flex flex-col gap-0.5 min-w-0">
                          <span className="text-[8px] text-slate-400 font-mono uppercase tracking-wide">Mitigation Action</span>
                          {isReadonly ? (
                            <p className="text-slate-700 dark:text-slate-300 font-medium">
                              {r.mitigationAction || 'No action defined'}
                            </p>
                          ) : (
                            <input
                              type="text"
                              value={r.mitigationAction || ''}
                              onChange={(e) => handleUpdateField(r.id, 'mitigationAction', e.target.value)}
                              placeholder="No action defined"
                              className="bg-transparent border-none text-slate-700 dark:text-slate-300 font-bold w-full outline-none focus:bg-slate-100/55 dark:focus:bg-slate-800/60 p-0.5 rounded"
                            />
                          )}
                        </div>

                        <div className="md:col-span-6 flex flex-col gap-1 font-mono min-w-0">
                          <span className="text-[8px] text-slate-400 uppercase tracking-wide">Probability (1–5 ISO/PMI Scale)</span>
                          {(() => {
                            const pScale = getProbabilityScale(r.probability);
                            return (
                              <>
                                {isReadonly ? (
                                  <span className={`text-[10px] font-bold px-2 py-1 rounded border w-fit ${pScale.badgeClass}`}>
                                    {pScale.level} — {pScale.label} ({pScale.shortMetric})
                                  </span>
                                ) : (
                                  <select
                                    value={r.probability}
                                    onChange={(e) => handleUpdateField(r.id, 'probability', parseInt(e.target.value, 10))}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 font-bold text-slate-700 dark:text-slate-200 outline-none text-[10px]"
                                    title={`${pScale.level} — ${pScale.label} (${pScale.shortMetric}): ${pScale.description}`}
                                  >
                                    {PROBABILITY_SCALE.map(s => (
                                      <option key={s.level} value={s.level}>
                                        {s.level} — {s.label} ({s.shortMetric})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </>
                            );
                          })()}
                        </div>

                        <div className="md:col-span-6 flex flex-col gap-1 font-mono min-w-0">
                          <span className="text-[8px] text-slate-400 uppercase tracking-wide">Impact Severity (1–5 ISO/FIDIC Scale)</span>
                          {(() => {
                            const iScale = getImpactScale(r.impact);
                            return (
                              <>
                                {isReadonly ? (
                                  <span className={`text-[10px] font-bold px-2 py-1 rounded border w-fit ${iScale.badgeClass}`}>
                                    {iScale.level} — {iScale.label} ({iScale.shortMetric})
                                  </span>
                                ) : (
                                  <select
                                    value={r.impact}
                                    onChange={(e) => handleUpdateField(r.id, 'impact', parseInt(e.target.value, 10))}
                                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 font-bold text-slate-700 dark:text-slate-200 outline-none text-[10px]"
                                    title={`${iScale.level} — ${iScale.label} (${iScale.shortMetric}): ${iScale.description}`}
                                  >
                                    {IMPACT_SCALE.map(s => (
                                      <option key={s.level} value={s.level}>
                                        {s.level} — {s.label} ({s.shortMetric})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </>
                            );
                          })()}
                        </div>

                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-3 flex items-start gap-1.5 text-[9px] text-slate-400 leading-normal">
            <Info className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
            <span>
              Risk matrices and indices are calculated dynamically according to FIDIC Clause 14 & ERA standard engineering manuals. Changes to risk ratings update the project cockpit in real-time.
            </span>
          </div>

        </div>

      </section>

    </div>
  );
}
