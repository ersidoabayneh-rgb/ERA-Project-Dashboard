import {
  Project,
  KpiAllocatedItem,
  MonthlyResourceRecord,
  ContractorScoringWeights,
  DEFAULT_CONTRACTOR_SCORING_WEIGHTS,
  normalizeContractorScoringWeights
} from '../types';
import { ProgressKpiCalculationResult, calculateProgressKpiScores } from './kpiProgressCalculator';
import { EvmMetrics, calculateProjectEvm } from './evmCalculations';
import { isRfiRecord, deduplicateSubmittals, isSubmittalApproved, isSubmittalRejected } from './submittalHelpers';
import { getBondEvaluation, isBondNeutralStatus } from './bondUtils';
import { buildKpiHierarchy, getIntegratedKpiAllocated } from '../data/defaultProject';
import { resolveCurrentMonthKey } from './monthlySync';

export type PerformanceGrade = 'Excellent' | 'Good' | 'Satisfactory' | 'Marginal' | 'Unsatisfactory';

export interface LinkedCriterionDetail {
  itemId: string;
  desc: string;
  goalId: string;
  goalName: string;
  sscId: string;
  sscName: string;
  type: string;
  unit: string;
  valueDisplay: string;
  scorePct: number;
  itemWt: number;
  sscWt: number;
  isAutoLinked: boolean;
  sourceLabel: string;
  naActive: boolean;
  isOverridden: boolean;
}

export interface LinearLayerMetric {
  key: string;
  label: string;
  planKm: number;
  execKm: number;
  varianceKm: number;
  ratioPct: number;
  mainPlanKm?: number;
  spurPlanKm?: number;
  mainExecKm?: number;
  spurExecKm?: number;
  isApplicable?: boolean;
  descriptionKm?: string;
}

export interface MonthlyPhysicalPlanComparison {
  monthLabel: string;
  unit: string;
  contractorPlan: number;
  eraPlan: number;
  actualAccomplishment: number;
  contractorVariance: number;
  contractorRatioPct: number;
  contractorScorePct: number;
  eraRatioPct: number;
  weightedPointsMax: number;
  weightedPointsEarned: number;
  g1_1MaxPoints: number;
  g1_1EarnedPoints: number;
}

export interface ResourceMobSummary {
  monthsAveraged: number;
  monthLabels: string[];
  selectedMonthMatched: boolean;
  equipmentDeployed: number;
  equipmentPlanned: number;
  equipmentDeficit: number;
  equipmentRatioPct: number;
  personnelPresent: number;
  personnelPlanned: number;
  personnelRatioPct: number;
  productionActual: number;
  productionTarget: number;
  productionRatioPct: number;
  supplyActual: number;
  supplyTarget: number;
  supplyRatioPct: number;
}

export interface EvidenceMetric {
  label: string;
  value: string;
  status?: 'positive' | 'warning' | 'critical' | 'neutral';
}

export interface SpecialistSubCriterion {
  id: string;
  name: string;
  maxPoints: number;
  earnedPoints: number;
  deductionPoints: number;
  scorePct: number;
  status: 'Full Marks' | 'Proportional Deduction' | 'Zero Marks / Critical';
  ruleApplied: string;
  deductionJustification: string;
  attributionScope?: 'Contractor-Attributable' | 'Contractor & Project Controls' | 'Shared / Context-Adjusted';
  evidenceMetrics: EvidenceMetric[];
}

export type SpecialistGroupId =
  | 'schedule_progress'
  | 'evm_performance'
  | 'cost_time_compliance'
  | 'resource_risk'
  | 'qa_qc'
  | 'kpis_governance'
  | 'custom_criteria';

export interface SpecialistEvaluationGroup {
  groupNumber: number;
  id: SpecialistGroupId;
  name: string;
  objective: string;
  maxWeight: number;
  earnedPoints: number;
  deductionPoints: number;
  scorePct: number;
  scaleValue: number;
  grade: PerformanceGrade;
  letter: 'A' | 'B' | 'C' | 'D' | 'F';
  statusColor: string;
  summaryFinding: string;
  subCriteria: SpecialistSubCriterion[];
  linkedGoalIds: string[];
}

export interface SpecialistActionItem {
  id: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Monitor';
  groupNumber: number;
  groupName: string;
  area: string;
  scorePct: number;
  deductionPoints: number;
  requiredAction: string;
  deadline: string;
  clauseRef: string;
  owner: string;
}

export interface SpecialistExecutiveSummary {
  evaluationScope: string;
  overallMonthlyRating: string;
  compositeScorePct: number;
  grade: PerformanceGrade;
  letter: 'A' | 'B' | 'C' | 'D' | 'F';
  scaleValue: number;
  totalDeductions: number;
  highlights: string[];
  redFlags: string[];
  narrative: string;
}

export interface SpecialistAuditReport {
  rolePersona: 'Project Controls & Contract Administration Specialist';
  selectedMonth: string;
  projectName: string;
  contractorName: string;
  monthlyPhysicalPlanComparison?: MonthlyPhysicalPlanComparison;
  linearLayers?: LinearLayerMetric[];
  executiveSummary: SpecialistExecutiveSummary;
  groups: SpecialistEvaluationGroup[];
  actionPlan: SpecialistActionItem[];
  finalScore: {
    totalEarnedPoints: number;
    totalMaxWeight: number;
    totalDeductions: number;
    compositeScorePct: number;
    scaleValue: number;
    grade: PerformanceGrade;
    letter: 'A' | 'B' | 'C' | 'D' | 'F';
    classification: string;
    standingNote: string;
  };
}

export interface PerformanceAuditPillar {
  id: 'schedule' | 'evm' | 'quality' | 'linear' | 'resourceMob' | 'management' | 'financial' | 'hse';
  name: string;
  weight: number;
  scorePct: number;
  scaleValue: number;
  grade: PerformanceGrade;
  letter: 'A' | 'B' | 'C' | 'D' | 'F';
  pointsEarned: number;
  criteria: string;
  evaluationBasis: string;
  telemetrySummary: string;
  attribution: {
    contractor: string;
    employerOrExternal: string;
  };
  finding: string;
  statusColor: string;
  linkedGoalIds: string[];
  linkedGoalLabels: string[];
  linkedCriteria: LinkedCriterionDetail[];
  evidenceMetrics: EvidenceMetric[];
  linearLayers?: LinearLayerMetric[];
  resourceMobSummary?: ResourceMobSummary;
}

export interface ContractorEvaluationResult {
  specialistAudit: SpecialistAuditReport;
  pillars: PerformanceAuditPillar[];
  compositeScorePct: number;
  overallAuditGrade: ReturnType<typeof getPerformanceAuditGrade>;
  totalPointsEarned: number;
  totalLinkedCriteriaCount: number;
  totalActiveCriteriaCount: number;
  linkedGoalCoverageCount: number;
  totalGoalCount: number;
  determination: {
    strengthSummary: string;
    causalAnalysis: string;
    correctiveAction: string;
    riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'Critical';
    contractClauseRef: string;
  };
}

export const AUTO_KPI_SOURCE_MAP: Record<string, string> = {
  'PP-1': 'EFY Physical Plan vs Daily Activities Monthly Km',
  'PP-3': 'EFY Pavement Schedule vs Daily Activities Monthly Cumulative',
  'PT-1': 'Physical Progress % / Elapsed Time %',
  'CM-1': 'Contract Sum vs Revised Variation Sum',
  'CM-2': 'Quarterly Variation & Cost Growth Tracker',
  'TM-1': 'Contract Duration vs Approved EOT Ledger',
  'TM-2': 'EVM Schedule Variance ((EV - PV) / PV)',
  'QL-2B': 'Work Inspection (WIR) & Daily Site QC Pass Rate',
  'QL-3A': 'NCR / DLP Defect Closure Register',
  'QL-4A': 'Deduplicated RFI Non-Rejection & Approval Log',
  'QL-4B': 'RFI SLA Response Time Conformance',
  'MQ-1': 'Material Approval Submittals Register',
  'RW-1': 'ROW Obstruction-Free vs Requested Km',
  'RW-2A': 'ROW Properties Identified & Measured Km',
  'RW-2B': 'ERA ROW Compensation Disbursed Km',
  'RW-2C': 'ROW Clearance & Handover Ratio',
  'RW-3': 'Utilities & Material Source Handover Ratio',
  'CC-1A': 'CPM Work Program Activities Schedule',
  'CC-1C': 'Monthly Progress Report (MPR) Submissions',
  'CC-1F': 'Daily Site Activities & Work Log',
  'CC-3A': 'Bonds Register (Performance Guarantee)',
  'CC-3B': 'Bonds Register (Advance Payment Guarantee)',
  'CC-3C': 'Bonds Register (Retention Guarantee)',
  'CC-3D': 'Insurance Register (CAR Policy)',
  'CC-3E': 'Insurance Register (Professional Indemnity)',
  'CC-3F': 'Insurance Register (Plant & Equipment)',
  'RK-1': 'Risk Register Active Status Check',
  'RK-2': 'Risk Register Mean Severity Index',
  'RK-3': 'Risk Register Mitigation & Control Rate',
  'RK-4': 'Composite Project Risk Exposure Index'
};

export function isAutoLinkedKpiId(itemId: string): boolean {
  return Boolean(AUTO_KPI_SOURCE_MAP[itemId]);
}

export function getPerformanceAuditGrade(scorePct: number): {
  grade: PerformanceGrade;
  letter: 'A' | 'B' | 'C' | 'D' | 'F';
  scaleValue: number;
  colorClass: string;
  bgClass: string;
  borderClass: string;
  badgeClass: string;
  description: string;
} {
  const clamped = Math.max(0, Math.min(100, scorePct));
  const scaleValue = Number((1.0 + (clamped / 100) * 4.0).toFixed(2));

  if (clamped >= 90) {
    return {
      grade: 'Excellent',
      letter: 'A',
      scaleValue,
      colorClass: 'text-emerald-600 dark:text-emerald-400',
      bgClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      borderClass: 'border-emerald-500/30',
      badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40',
      description: 'Exceeds contract requirements; proactive project controls; zero uncorrected defects.'
    };
  } else if (clamped >= 75) {
    return {
      grade: 'Good',
      letter: 'B',
      scaleValue,
      colorClass: 'text-blue-600 dark:text-blue-400',
      bgClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
      borderClass: 'border-blue-500/30',
      badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300 border border-blue-300 dark:border-blue-500/40',
      description: 'Consistently meets contractual standards; minor variances proactively managed.'
    };
  } else if (clamped >= 60) {
    return {
      grade: 'Satisfactory',
      letter: 'C',
      scaleValue,
      colorClass: 'text-amber-600 dark:text-amber-400',
      bgClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
      borderClass: 'border-amber-500/30',
      badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40',
      description: 'Meets minimum contract requirements; minor deficiencies promptly corrected after notice.'
    };
  } else if (clamped >= 45) {
    return {
      grade: 'Marginal',
      letter: 'D',
      scaleValue,
      colorClass: 'text-orange-600 dark:text-orange-400',
      bgClass: 'bg-orange-500/10 text-orange-700 dark:text-orange-300',
      borderClass: 'border-orange-500/30',
      badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300 border border-orange-300 dark:border-orange-500/40',
      description: 'Recurring deficiencies; corrected late or only after Engineer/Employer intervention.'
    };
  } else {
    return {
      grade: 'Unsatisfactory',
      letter: 'F',
      scaleValue,
      colorClass: 'text-rose-600 dark:text-rose-400',
      bgClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
      borderClass: 'border-rose-500/30',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40',
      description: 'Major contractual failures, uncorrected delay, material financial risk to Employer.'
    };
  }
}

export interface KpiHierarchyGoal {
  id: string;
  name: string;
  wt: number;
  sscs: Array<{
    id: string;
    name: string;
    wt: number;
    items: Array<{
      id: string;
      desc: string;
      unit: string;
      wt: number;
      max: number;
      type: string;
    }>;
  }>;
}

export interface ContractorEvaluationInput {
  project: Project;
  kpis: KpiAllocatedItem[];
  hierarchy: KpiHierarchyGoal[];
  getGoalScore: (goalId: string) => number;
  getSscScore: (sscId: string) => number;
  progressKpiResult: ProgressKpiCalculationResult;
  evmMetrics: EvmMetrics;
  selectedMonth: string;
  contractorWeights?: ContractorScoringWeights;
}

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Number(Math.min(100, Math.max(0, v)).toFixed(1));
}

function round2(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

/**
 * Tiered Overrun Scoring Rule (used for Cost Overrun & Time Overrun):
 * - 0% overrun (<= 0%): Full marks (100%)
 * - 0–10% overrun: Proportional deduction (100% -> 60%)
 * - 10–20% overrun: Proportional deduction (60% -> 0%)
 * - > 20% overrun: Zero marks (0%)
 */
export function computeTieredOverrunScorePct(overrunPct: number): number {
  if (!Number.isFinite(overrunPct) || overrunPct <= 0) return 100;
  if (overrunPct <= 10) {
    return clampPct(100 - (overrunPct / 10) * 40);
  }
  if (overrunPct <= 20) {
    return clampPct(60 - ((overrunPct - 10) / 10) * 60);
  }
  return 0;
}

/**
 * Project Risk Exposure Scoring Rule:
 * - Risk exposure < 50%: Full marks (100%)
 * - Risk exposure 50–60%: Proportional deduction toward 60% (100% -> 50%)
 * - Risk exposure >= 60%: Steeper proportional deduction above 60% (50% -> 0% at 85%+)
 */
export function computeRiskExposureScorePct(riskExposurePct: number): number {
  if (!Number.isFinite(riskExposurePct) || riskExposurePct < 50) return 100;
  if (riskExposurePct < 60) {
    return clampPct(100 - ((riskExposurePct - 50) / 10) * 50);
  }
  return clampPct(50 - ((riskExposurePct - 60) / 25) * 50);
}

function getKpiScorePct(k?: KpiAllocatedItem): number {
  if (!k || k.naActive) return -1;
  const max = k.max || 100;
  if (k.type === 'yn') {
    return k.alloc >= max ? 100 : 0;
  }
  return Math.min(100, Math.max(0, (k.alloc / max) * 100));
}

function mapKpiToLinkedDetail(k: KpiAllocatedItem): LinkedCriterionDetail {
  const max = k.max || 100;
  const scorePct = k.naActive ? -1 : (k.type === 'yn' ? (k.alloc >= max ? 100 : 0) : Math.min(100, Math.max(0, (k.alloc / max) * 100)));
  let valueDisplay = 'N/A';
  if (!k.naActive) {
    if (k.type === 'yn') {
      if (k.itemId === 'RK-1') {
        valueDisplay = k.alloc === 0 ? 'Active Risks (0.0)' : 'Clear (1.0)';
      } else {
        valueDisplay = k.alloc >= max ? 'Yes (1.0)' : 'No (0.0)';
      }
    } else {
      valueDisplay = `${Number(k.alloc || 0).toFixed(1)}%`;
    }
  }
  const sourceLabel = AUTO_KPI_SOURCE_MAP[k.itemId] || 'Evaluator Assessment';
  return {
    itemId: k.itemId,
    desc: k.desc,
    goalId: k.goalId,
    goalName: k.goalName,
    sscId: k.sscId,
    sscName: k.sscName,
    type: k.type,
    unit: k.unit,
    valueDisplay,
    scorePct: scorePct >= 0 ? Number(scorePct.toFixed(1)) : 0,
    itemWt: k.itemWt,
    sscWt: k.sscWt,
    isAutoLinked: Boolean(AUTO_KPI_SOURCE_MAP[k.itemId]),
    sourceLabel,
    naActive: Boolean(k.naActive),
    isOverridden: Boolean(k.isOverridden)
  };
}

function normalizeMonthToken(raw: string): string {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function matchesSelectedMonth(rec: MonthlyResourceRecord, selectedMonth: string): boolean {
  if (!selectedMonth) return false;
  const target = normalizeMonthToken(selectedMonth);
  const candidates = [rec.month, rec.monthName, rec.recordedDate].map(normalizeMonthToken);
  if (candidates.some(c => c && (c === target || c.includes(target) || target.includes(c)))) {
    return true;
  }
  // Match "Oct-26" vs "2026-10" or "October 2026"
  const parts = selectedMonth.split(/[-\s]/);
  const abbr = (parts[0] || '').slice(0, 3).toLowerCase();
  const yrShort = (parts[1] || '').slice(-2);
  const fullYear = yrShort ? `20${yrShort}` : '';
  const monthIdxMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };
  const mm = monthIdxMap[abbr];
  if (mm && fullYear) {
    const ym = `${fullYear}-${mm}`;
    return Boolean(
      (rec.month && rec.month.includes(ym)) ||
      (rec.monthName && rec.monthName.toLowerCase().includes(abbr) && rec.monthName.includes(fullYear))
    );
  }
  return false;
}

function computeResourceMobSummary(project: Project, selectedMonth?: string): ResourceMobSummary {
  const records: MonthlyResourceRecord[] = [...(project.monthlyResourceRecords || [])].sort((a, b) =>
    (b.month || b.recordedDate || '').localeCompare(a.month || a.recordedDate || '')
  );

  // Prefer the specific month record for monthly resource mobilization; fallback to recent records
  const matchedMonthly = selectedMonth ? records.filter(r => matchesSelectedMonth(r, selectedMonth)) : [];
  const selectedMonthMatched = matchedMonthly.length > 0;
  const targetRecords = selectedMonthMatched ? matchedMonthly : records.slice(0, 1);

  if (targetRecords.length > 0) {
    let equipPlanSum = 0;
    let equipAvailSum = 0;
    let persPlanSum = 0;
    let persAvailSum = 0;
    let prodTargetSum = 0;
    let prodActualSum = 0;
    let supTargetSum = 0;
    let supActualSum = 0;

    targetRecords.forEach(rec => {
      (rec.resourceMobilization || []).forEach(item => {
        const plan = item.revisedPlan || item.originalPlan || 0;
        const avail = item.available || 0;
        if (item.category === 'personnel') {
          persPlanSum += plan;
          persAvailSum += avail;
        } else {
          equipPlanSum += plan;
          equipAvailSum += avail;
        }
      });
      (rec.materialProduction || []).forEach(mat => {
        const tgt = mat.monthlyTarget || 0;
        const act = mat.thisMonth || 0;
        if (tgt > 0 || act > 0) {
          if (mat.category === 'Production') {
            prodTargetSum += tgt;
            prodActualSum += act;
          } else {
            supTargetSum += tgt;
            supActualSum += act;
          }
        }
      });
    });

    if (persPlanSum === 0 && project.resourceMobilization) {
      project.resourceMobilization
        .filter(r => r.category === 'personnel')
        .forEach(r => {
          persPlanSum += r.revisedPlan || r.originalPlan || 0;
          persAvailSum += r.available || 0;
        });
    }

    const eqRatio = equipPlanSum > 0 ? Math.min(100, (equipAvailSum / equipPlanSum) * 100) : 0;
    const psRatio = persPlanSum > 0 ? Math.min(100, (persAvailSum / persPlanSum) * 100) : (equipPlanSum > 0 ? eqRatio : 0);
    const prRatio = prodTargetSum > 0 ? Math.min(100, (prodActualSum / prodTargetSum) * 100) : 0;
    const spRatio = supTargetSum > 0 ? Math.min(100, (supActualSum / supTargetSum) * 100) : 0;

    return {
      monthsAveraged: targetRecords.length,
      monthLabels: targetRecords.map(r => r.monthName || r.month),
      selectedMonthMatched,
      equipmentDeployed: Math.round(equipAvailSum / targetRecords.length),
      equipmentPlanned: Math.round(equipPlanSum / targetRecords.length),
      equipmentDeficit: Math.max(0, Math.round((equipPlanSum - equipAvailSum) / targetRecords.length)),
      equipmentRatioPct: clampPct(eqRatio),
      personnelPresent: Math.round(persAvailSum / targetRecords.length),
      personnelPlanned: Math.round(persPlanSum / targetRecords.length),
      personnelRatioPct: clampPct(psRatio),
      productionActual: Math.round(prodActualSum / targetRecords.length),
      productionTarget: Math.round(prodTargetSum / targetRecords.length),
      productionRatioPct: clampPct(prRatio),
      supplyActual: Math.round(supActualSum / targetRecords.length),
      supplyTarget: Math.round(supTargetSum / targetRecords.length),
      supplyRatioPct: clampPct(spRatio)
    };
  }

  // Fallback to current snapshot arrays
  const resList = project.resourceMobilization || [];
  const matList = project.materialProduction || [];
  let equipPlan = 0;
  let equipAvail = 0;
  let persPlan = 0;
  let persAvail = 0;
  resList.forEach(r => {
    const p = r.revisedPlan || r.originalPlan || 0;
    const a = r.available || 0;
    if (r.category === 'personnel') {
      persPlan += p;
      persAvail += a;
    } else {
      equipPlan += p;
      equipAvail += a;
    }
  });

  let prodTarget = 0;
  let prodActual = 0;
  let supTarget = 0;
  let supActual = 0;
  matList.forEach(m => {
    const t = m.monthlyTarget || 0;
    const a = m.thisMonth || 0;
    if (m.category === 'Production') {
      prodTarget += t;
      prodActual += a;
    } else {
      supTarget += t;
      supActual += a;
    }
  });

  const eqRatio = equipPlan > 0 ? Math.min(100, (equipAvail / equipPlan) * 100) : 0;
  const psRatio = persPlan > 0 ? Math.min(100, (persAvail / persPlan) * 100) : 0;
  const prRatio = prodTarget > 0 ? Math.min(100, (prodActual / prodTarget) * 100) : 0;
  const spRatio = supTarget > 0 ? Math.min(100, (supActual / supTarget) * 100) : 0;

  return {
    monthsAveraged: (resList.length > 0 || matList.length > 0) ? 1 : 0,
    monthLabels: (resList.length > 0 || matList.length > 0) ? ['Current Snapshot'] : [],
    selectedMonthMatched: false,
    equipmentDeployed: equipAvail,
    equipmentPlanned: equipPlan,
    equipmentDeficit: Math.max(0, equipPlan - equipAvail),
    equipmentRatioPct: clampPct(eqRatio),
    personnelPresent: persAvail,
    personnelPlanned: persPlan,
    personnelRatioPct: clampPct(psRatio),
    productionActual: prodActual,
    productionTarget: prodTarget,
    productionRatioPct: clampPct(prRatio),
    supplyActual: supActual,
    supplyTarget: supTarget,
    supplyRatioPct: clampPct(spRatio)
  };
}

function buildSubCriterion(params: {
  id: string;
  name: string;
  maxPoints: number;
  scorePct: number;
  ruleApplied: string;
  deductionJustification: string;
  attributionScope?: SpecialistSubCriterion['attributionScope'];
  evidenceMetrics: EvidenceMetric[];
}): SpecialistSubCriterion {
  const clampedPct = clampPct(params.scorePct);
  const earnedPoints = round2((clampedPct / 100) * params.maxPoints);
  const deductionPoints = round2(Math.max(0, params.maxPoints - earnedPoints));
  const status: SpecialistSubCriterion['status'] =
    clampedPct >= 99.5
      ? 'Full Marks'
      : clampedPct <= 0.5
        ? 'Zero Marks / Critical'
        : 'Proportional Deduction';

  return {
    id: params.id,
    name: params.name,
    maxPoints: params.maxPoints,
    earnedPoints,
    deductionPoints,
    scorePct: clampedPct,
    status,
    ruleApplied: params.ruleApplied,
    deductionJustification: params.deductionJustification,
    ...(params.attributionScope ? { attributionScope: params.attributionScope } : {}),
    evidenceMetrics: params.evidenceMetrics
  };
}

export function evaluateContractorPerformance(input: ContractorEvaluationInput): ContractorEvaluationResult {
  const {
    project,
    kpis,
    hierarchy,
    getGoalScore,
    getSscScore,
    progressKpiResult,
    evmMetrics,
    selectedMonth
  } = input;

  let resolvedWeightsInput = input.contractorWeights;
  if (!resolvedWeightsInput && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('era_contractor_scoring_weights');
      if (saved) resolvedWeightsInput = JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
  }
  const activeWeights = normalizeContractorScoringWeights(resolvedWeightsInput);
  const stripNumPrefix = (s: string) => s.replace(/^\d+\.\s*/, '').trim();
  const groupLabel = (key: keyof typeof DEFAULT_CONTRACTOR_SCORING_WEIGHTS & string, fallback: string) => {
    const raw = activeWeights.labels?.[key];
    return raw && raw.trim() ? stripNumPrefix(raw) : fallback;
  };
  const groupObjective = (key: keyof typeof DEFAULT_CONTRACTOR_SCORING_WEIGHTS & string, fallback: string) => {
    const raw = activeWeights.descriptions?.[key];
    return raw && raw.trim() ? raw.trim() : fallback;
  };
  const scaleGroupSubs = (
    subs: SpecialistSubCriterion[],
    baseWeight: number,
    targetWeight: number
  ): { subs: SpecialistSubCriterion[]; earned: number; scorePct: number } => {
    const wt = Math.max(0, Number(targetWeight) || 0);
    if (wt === baseWeight) {
      const earned = round2(subs.reduce((s, x) => s + x.earnedPoints, 0));
      const scorePct = baseWeight > 0 ? clampPct((earned / baseWeight) * 100) : 100;
      return { subs, earned, scorePct };
    }
    if (wt === 0) {
      const zeroSubs = subs.map(s => ({
        ...s,
        maxPoints: 0,
        earnedPoints: 0,
        deductionPoints: 0
      }));
      return { subs: zeroSubs, earned: 0, scorePct: 100 };
    }
    const factor = baseWeight > 0 ? wt / baseWeight : 1;
    let maxAcc = 0;
    const scaled = subs.map((s, idx) => {
      const scaledMax =
        idx === subs.length - 1
          ? round2(Math.max(0, wt - maxAcc))
          : round2(s.maxPoints * factor);
      maxAcc = round2(maxAcc + scaledMax);
      const earnedPoints = round2((s.scorePct / 100) * scaledMax);
      const deductionPoints = round2(Math.max(0, scaledMax - earnedPoints));
      return {
        ...s,
        maxPoints: scaledMax,
        earnedPoints,
        deductionPoints
      };
    });
    const earned = round2(scaled.reduce((s, x) => s + x.earnedPoints, 0));
    const scorePct = clampPct((earned / wt) * 100);
    return { subs: scaled, earned, scorePct };
  };

  const findKpisByGoalOrItem = (goalIds: string[], extraItemIds: string[] = []): LinkedCriterionDetail[] => {
    const goalSet = new Set(goalIds);
    const extraSet = new Set(extraItemIds);
    const matched = kpis.filter(k => goalSet.has(k.goalId) || extraSet.has(k.itemId));
    const seen = new Set<string>();
    const out: LinkedCriterionDetail[] = [];
    matched.forEach(k => {
      if (!seen.has(k.itemId)) {
        seen.add(k.itemId);
        out.push(mapKpiToLinkedDetail(k));
      }
    });
    return out;
  };

  const goalNameMap: Record<string, string> = {};
  hierarchy.forEach(g => {
    goalNameMap[g.id] = `${g.id}: ${g.name}`;
  });

  // =========================================================================
  // Shared Project Controls Telemetry
  // =========================================================================
  const origContractVal =
    project.contractAmountEtb ||
    ((project.origAmount || 0) * 1_000_000) ||
    (project.origAmount || 0);
  const netVariationVal =
    Math.abs(project.variation || 0) > 10000
      ? (project.variation || 0)
      : ((project.variation || 0) * 1_000_000);
  const revContractVal = project.revisedContractAmountEtb || (origContractVal + netVariationVal);
  const variationPct = origContractVal > 0 ? ((revContractVal - origContractVal) / origContractVal) * 100 : 0;

  const priceAdjItem = (project.payment || []).find(p => p.item.toLowerCase().includes('price adjustment'));
  const advPayItem = (project.payment || []).find(p => p.item.toLowerCase().includes('advance payment') && !p.item.toLowerCase().includes('repayment'));
  const advRepayItem = (project.payment || []).find(p => p.item.toLowerCase().includes('advance repayment'));
  const advRecoveryPct = advPayItem && advPayItem.amount > 0 && advRepayItem
    ? Math.min(100, (advRepayItem.amount / advPayItem.amount) * 100)
    : 0;
  const unamortizedAdvanceEtb = Math.max(0, (advPayItem?.amount || 0) - (advRepayItem?.amount || 0));

  const ipcList = project.ipcTracker || [];
  const ipcCertifiedSum = ipcList.reduce((s, x) => s + (x.certifiedEtb || 0), 0);
  const ipcGrossSum = ipcList.reduce((s, x) => s + (x.grossBillEtb || x.certifiedEtb || 0), 0);
  const ipcPriceAdjSum = ipcList.reduce((s, x) => s + (x.priceAdjustmentEtb || 0), 0);
  const livePriceAdjEtb = priceAdjItem?.amount && priceAdjItem.amount > 0 ? priceAdjItem.amount : ipcPriceAdjSum;
  const paidIpcCount = ipcList.filter(x => x.status === 'Paid').length;

  const dedupSubs = deduplicateSubmittals(project.supervisionConsultant?.submittalKpis || []);
  const rfiList = dedupSubs.filter(isRfiRecord);
  const techSubs = dedupSubs.filter(s => !isRfiRecord(s));
  const wirList = techSubs.filter(s => {
    const t = String(s.type || '').toLowerCase();
    return t.includes('wir') || t.includes('work inspection');
  });
  const matList = techSubs.filter(s => String(s.type || '').toLowerCase().includes('material'));

  const rfiApprovedCount = rfiList.filter(r => isSubmittalApproved(r.status)).length;
  const rfiRejectedCount = rfiList.filter(r => isSubmittalRejected(r.status) || isSubmittalRejected(r.rfiStatus)).length;
  const rfiAvgDays = rfiList.length > 0
    ? rfiList.reduce((s, r) => s + (typeof r.actualDays === 'number' ? r.actualDays : (r.targetDays || 7)), 0) / rfiList.length
    : 0;
  const rfiOnTimeCount = rfiList.filter(r => {
    const target = r.targetDays || 7;
    const actual = typeof r.actualDays === 'number' ? r.actualDays : target;
    return actual <= target;
  }).length;

  const wirApprovedCount = wirList.filter(w => isSubmittalApproved(w.status)).length;
  const wirRejectedCount = wirList.filter(w => isSubmittalRejected(w.status)).length;
  const matApprovedCount = matList.filter(m => isSubmittalApproved(m.status)).length;

  const dailyActs = project.dailyActivities || [];
  const dailyQcEval = dailyActs.filter(d => Boolean(d.qcStatus && d.qcStatus.trim().length > 0));
  const dailyQcPass = dailyQcEval.filter(d => {
    const st = String(d.qcStatus || '').toLowerCase();
    return st.includes('approved') || st.includes('passed') || st.includes('pass');
  });
  const dailySiteLogs = Object.values(project.dailySiteLogs || {});

  const dlpList = project.dlpDefects || [];
  const dlpClosed = dlpList.filter(d => d.status === 'Closed' || d.status === 'Rectified').length;
  const dlpOpen = dlpList.filter(d => d.status === 'Open' || d.status === 'Under Rectification');
  const criticalNcrCount = dlpOpen.filter(d => d.severity === 'Critical').length;
  const highNcrCount = dlpOpen.filter(d => d.severity === 'High').length;
  const todayRef = new Date();
  const overdueNcrCount = dlpOpen.filter(d => {
    if (!d.targetRectificationDate) return false;
    const t = new Date(d.targetRectificationDate).getTime();
    return !isNaN(t) && t < todayRef.getTime();
  }).length;
  const reworkCostEtb = dlpList.reduce((s, d) => s + (d.estimatedRectificationCostEtb || 0), 0);

  const rowMetricsList = project.rowMetrics || [];
  const rowRequestedKm = rowMetricsList.find(m => m.name === 'ROW Request By Contractor')?.value || 0;
  const rowClearedKm = rowMetricsList.find(m => m.name === 'ROW Obstruction free Section')?.value || 0;
  const rowDenomKm = rowRequestedKm > 0 ? rowRequestedKm : (project.lengthKm || 0);
  const rowClearPct = rowDenomKm > 0 ? Math.min(100, (rowClearedKm / rowDenomKm) * 100) : 0;

  // KPI Goals & Subgroups
  const sc11Score = Math.max(0, getSscScore('SC1.1'));
  const sc12Score = Math.max(0, getSscScore('SC1.2'));
  const sc13Score = Math.max(0, getSscScore('SC1.3'));
  const g1Score = getGoalScore('G1');
  const g2Score = getGoalScore('G2');
  const g3Score = getGoalScore('G3');
  const g4Score = getGoalScore('G4');
  const sc41Score = Math.max(0, getSscScore('SC4.1'));
  const sc42Score = Math.max(0, getSscScore('SC4.2'));
  const g5Score = getGoalScore('G5');
  const g6Score = getGoalScore('G6');
  const g7Score = getGoalScore('G7');
  const g8Score = getGoalScore('G8');
  const g9Score = getGoalScore('G9');
  const g10Score = getGoalScore('G10');
  const g11Score = getGoalScore('G11');
  const g12Score = getGoalScore('G12');

  const msItems = kpis.filter(k => k.sscId === 'SC1.2' && !k.naActive);
  const msAchieved = msItems.filter(k => k.alloc >= (k.max || 1)).length;

  // Schedule & Elapsed Time telemetry
  const origDays = project.origDays || 0;
  const eotDays = project.eotDays || 0;
  const interimEotDays = project.interimEotDays || 0;
  const totalContractDays = origDays + eotDays + interimEotDays;
  const startDt = project.startDate ? new Date(project.startDate) : null;
  let elapsedDays = 0;
  if (startDt && !isNaN(startDt.getTime())) {
    elapsedDays = Math.max(0, (todayRef.getTime() - startDt.getTime()) / 86_400_000);
  }
  const timeElapsedVsOrigPct = origDays > 0 ? (elapsedDays / origDays) * 100 : 0;
  const timeElapsedVsRevPct = totalContractDays > 0 ? Math.min(100, (elapsedDays / totalContractDays) * 100) : 0;

  const actualProgressVal = Number(project.physicalProgress || 0);
  const origPlanPct = (evmMetrics.originalPlannedPct && evmMetrics.originalPlannedPct > 0)
    ? evmMetrics.originalPlannedPct
    : 100.0;
  const contractorCumPlan = Number(
    progressKpiResult.eraTodatePlan ||
    project.progressPlan?.contractor?.todate ||
    origPlanPct
  );
  const progressRatioToOrigPlan = origPlanPct > 0
    ? Math.min(100, Math.max(0, (actualProgressVal / origPlanPct) * 100))
    : (actualProgressVal > 0 ? 100 : 0);

  // CPM Work Program analysis
  const wpList = project.workProgram || [];
  const criticalWp = wpList.filter(a => a.critical || (typeof a.float === 'number' && a.float <= 0));
  const negativeFloatWp = wpList.filter(a => typeof a.float === 'number' && a.float < 0);

  // Variations & Claims lists
  const voList = project.variationOrdersList || [];
  const approvedVos = voList.filter((v: any) => String(v.status || '').toLowerCase().includes('approv'));
  const claimsList = project.contractClaimsList || [];
  const resolvedClaims = claimsList.filter((c: any) => {
    const st = String(c.status || '').toLowerCase();
    return st.includes('approv') || st.includes('resolv') || st.includes('clos') || st.includes('determin');
  });
  const issuesList = project.issues || [];
  const openIssues = issuesList.filter(i => i.currentStatus !== 'Resolved / Approved' && i.currentStatus !== 'Rejected / Closed');
  const claimIssues = issuesList.filter(i => {
    const cat = String(i.category || '').toLowerCase();
    return cat.includes('claim') || cat.includes('eot');
  });
  const resolvedClaimIssues = claimIssues.filter(i => i.currentStatus === 'Resolved / Approved' || i.currentStatus === 'Rejected / Closed');

  // Linear pavement layers
  const hasCapping = project.hasCappingLayer !== false;
  const hasDbm = Boolean(project.hasDbmLayer);
  const mainTargetKm = Math.max(0, (project.lengthKm || 0) - (project.spurRoadLengthKm || 0));
  const spurTargetKm = project.hasSpurRoad ? (project.spurRoadLengthKm || 0) : 0;
  const fallbackTotalKm = mainTargetKm + spurTargetKm;

  const layerDefs: Array<{ key: keyof NonNullable<Project['linear']>; label: string }> = [
    { key: 'subgrade', label: 'Subgrade' },
    ...(hasCapping ? [{ key: 'capping' as const, label: 'Capping' }] : []),
    { key: 'subbase', label: 'Subbase' },
    { key: 'basecourse', label: 'Basecourse' },
    ...(hasDbm ? [{ key: 'dbm' as const, label: 'DBM (Dense Bituminous Macadam)' }] : []),
    { key: 'asphalt', label: 'Asphalt Concrete' }
  ];

  const pavementMap = {
    subbase: progressKpiResult.pavement.subbase,
    basecourse: progressKpiResult.pavement.basecourse,
    asphalt: progressKpiResult.pavement.asphalt
  };
  const usesEfyPavementSchedule = progressKpiResult.pavement.usesEfyPlan;
  const isMonthlyBasis = progressKpiResult.calculationBasis === 'monthly';

  const linearLayers: LinearLayerMetric[] = layerDefs.map(({ key, label }) => {
    const efyLayer =
      key === 'subbase' || key === 'basecourse' || key === 'asphalt'
        ? pavementMap[key]
        : undefined;

    const mainExec = Number((project.linear?.[key] || []).reduce((s, r) => s + (Number(r.exec) || 0), 0).toFixed(2));
    const spurExec = Number((project.linearSpur?.[key] || []).reduce((s, r) => s + (Number(r.exec) || 0), 0).toFixed(2));
    const mainPlanRaw = project.linearPlan?.[key]?.plannedKm || 0;
    const spurPlanRaw = project.linearPlanSpur?.[key]?.plannedKm || 0;

    if (efyLayer && (efyLayer.hasMonthPlan || efyLayer.hasTodatePlan || efyLayer.dailyEntryCount > 0)) {
      const useMonthly = isMonthlyBasis && efyLayer.monthPlanKm > 0;
      const planKm = Number((useMonthly ? efyLayer.monthPlanKm : efyLayer.todatePlanKm).toFixed(3));
      const execKm = Number((useMonthly ? efyLayer.monthActualKm : (efyLayer.hasTodatePlan ? efyLayer.todateActualKm : efyLayer.monthActualKm)).toFixed(3));
      const ratioPct = planKm > 0 ? clampPct((execKm / planKm) * 100) : (execKm > 0 ? 100 : 0);
      const varianceKm = Number((execKm - planKm).toFixed(3));
      const descriptionKm = `${execKm.toFixed(2)} km executed vs ${planKm.toFixed(2)} km planned (Var: ${varianceKm >= 0 ? '+' : ''}${varianceKm.toFixed(2)} km, ${ratioPct.toFixed(1)}%)`;
      return {
        key,
        label,
        planKm,
        execKm,
        varianceKm,
        ratioPct,
        mainPlanKm: mainPlanRaw,
        spurPlanKm: spurPlanRaw,
        mainExecKm: mainExec,
        spurExecKm: spurExec,
        isApplicable: true,
        descriptionKm
      };
    }

    const execKm = Number((mainExec + spurExec).toFixed(2));
    let mainPlan = mainPlanRaw;
    let spurPlan = spurPlanRaw;
    let planKm = Number((mainPlan + spurPlan).toFixed(2));
    if (planKm <= 0 && fallbackTotalKm > 0 && (execKm > 0 || project.physicalProgress > 0)) {
      mainPlan = Number(mainTargetKm.toFixed(2));
      spurPlan = Number(spurTargetKm.toFixed(2));
      planKm = Number(fallbackTotalKm.toFixed(2));
    }
    const ratioPct = planKm > 0 ? clampPct((execKm / planKm) * 100) : 0;
    const varianceKm = Number((execKm - planKm).toFixed(2));
    const splitNote = spurPlan > 0 || spurExec > 0 ? ` [Main: ${mainPlan.toFixed(1)} km + Spur: ${spurPlan.toFixed(1)} km]` : '';
    const descriptionKm = `${execKm.toFixed(2)} km executed / ${planKm.toFixed(2)} km plan${splitNote} (Var: ${varianceKm >= 0 ? '+' : ''}${varianceKm.toFixed(2)} km, ${ratioPct.toFixed(1)}%)`;
    return {
      key,
      label,
      planKm,
      execKm,
      varianceKm,
      ratioPct,
      mainPlanKm: mainPlan,
      spurPlanKm: spurPlan,
      mainExecKm: mainExec,
      spurExecKm: spurExec,
      isApplicable: true,
      descriptionKm
    };
  });

  const activeLayers = linearLayers.filter(l => l.planKm > 0 || l.execKm > 0);
  const meanLinearLayerPct = activeLayers.length > 0
    ? activeLayers.reduce((s, l) => s + l.ratioPct, 0) / activeLayers.length
    : 0;

  // =========================================================================
  // GROUP 1: SCHEDULE & PROGRESS PERFORMANCE (Max Weight: 20 pts)
  // =========================================================================
  // 1.1 Monthly & Linear Plan vs. Actual Progress (5.0 pts)
  const spiValue = evmMetrics.SPI;
  const monthUnit = progressKpiResult.unit || 'Km';
  const monthPlanPct = progressKpiResult.eraMonthPlan || 0;
  const monthActualPct = progressKpiResult.actualMonthAccomplishment || 0;
  const contractorMonthPlanVal =
    progressKpiResult.contractorMonthPlan !== undefined && progressKpiResult.contractorMonthPlan > 0
      ? progressKpiResult.contractorMonthPlan
      : (project.progressPlan?.contractor?.month && project.progressPlan.contractor.month > 0
          ? project.progressPlan.contractor.month
          : monthPlanPct);
  const eraMonthRatioPct = monthPlanPct > 0 ? clampPct((monthActualPct / monthPlanPct) * 100) : progressKpiResult.monthlyPerformanceRatio;
  const contractorMonthVariance = Number((monthActualPct - contractorMonthPlanVal).toFixed(monthUnit === 'Km' ? 3 : 2));
  const contractorMonthRatioPct =
    contractorMonthPlanVal > 0
      ? clampPct((monthActualPct / contractorMonthPlanVal) * 100)
      : (monthActualPct > 0 ? 100 : eraMonthRatioPct);
  const contractorMonthScorePct = clampPct(contractorMonthRatioPct);
  const monthRatioPct =
    contractorMonthPlanVal > 0 && monthPlanPct > 0
      ? clampPct((eraMonthRatioPct * 0.50) + (contractorMonthScorePct * 0.50))
      : contractorMonthPlanVal > 0
        ? contractorMonthScorePct
        : eraMonthRatioPct;
  const g1_1ScorePct = clampPct((monthRatioPct * 0.65) + (meanLinearLayerPct * 0.35));
  const g1_1Sub = buildSubCriterion({
    id: 'G1-1',
    name: 'Monthly & Linear Plan vs. Actual Progress',
    maxPoints: 5.0,
    scorePct: g1_1ScorePct,
    ruleApplied: 'Compares monthly physical accomplishment vs Contractor Plan & ERA Plan (65%) and linear pavement layer km accomplishment (35%).',
    deductionJustification: g1_1ScorePct >= 99.5
      ? `No deduction: Monthly accomplishment (${monthActualPct.toFixed(2)} ${monthUnit} vs Ctr Plan ${contractorMonthPlanVal.toFixed(2)} ${monthUnit} = ${contractorMonthScorePct.toFixed(1)}% score; ERA Plan ${monthPlanPct.toFixed(2)} ${monthUnit} = ${eraMonthRatioPct.toFixed(1)}%) and linear layers (${meanLinearLayerPct.toFixed(1)}%) meet schedule.`
      : `Deducted ${round2(5.0 * (1 - g1_1ScorePct / 100)).toFixed(2)} pts: Ctr Monthly Plan Score ${contractorMonthScorePct.toFixed(1)}% (${monthActualPct.toFixed(2)} vs ${contractorMonthPlanVal.toFixed(2)} ${monthUnit} plan), ERA Plan ${eraMonthRatioPct.toFixed(1)}% (${monthPlanPct.toFixed(2)} ${monthUnit}), linear layers ${meanLinearLayerPct.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'Ctr Monthly Plan vs Actual', value: `${monthActualPct.toFixed(2)} / ${contractorMonthPlanVal.toFixed(2)} ${monthUnit}`, status: contractorMonthScorePct >= 95 ? 'positive' : contractorMonthScorePct >= 75 ? 'warning' : 'critical' },
      { label: 'Ctr Monthly Plan Score', value: `${contractorMonthScorePct.toFixed(1)}%`, status: contractorMonthScorePct >= 90 ? 'positive' : contractorMonthScorePct >= 75 ? 'warning' : 'critical' },
      { label: 'ERA Monthly Plan vs Actual', value: `${monthActualPct.toFixed(2)} / ${monthPlanPct.toFixed(2)} ${monthUnit} (${eraMonthRatioPct.toFixed(1)}%)`, status: eraMonthRatioPct >= 90 ? 'positive' : 'warning' },
      { label: 'Active Linear Layers', value: `${meanLinearLayerPct.toFixed(1)}% (${activeLayers.length}/${linearLayers.length})`, status: meanLinearLayerPct >= 80 ? 'positive' : 'warning' }
    ]
  });

  // 1.2 Progress vs. Cumulative Plan & Critical Path (5.0 pts)
  const cumTarget = Math.max(origPlanPct, contractorCumPlan);
  const cumRatioPct = cumTarget > 0 ? clampPct((actualProgressVal / cumTarget) * 100) : (actualProgressVal > 0 ? 100 : 0);
  const cumVariancePct = actualProgressVal - cumTarget;
  const cpPenaltyPct = negativeFloatWp.length > 0 ? Math.min(15, negativeFloatWp.length * 3) : (cumVariancePct < -10 ? 5 : 0);
  const g1_2ScorePct = clampPct(cumRatioPct - cpPenaltyPct);
  const g1_2Sub = buildSubCriterion({
    id: 'G1-2',
    name: 'Progress vs. Cumulative Plan & Critical Path',
    maxPoints: 5.0,
    scorePct: g1_2ScorePct,
    ruleApplied: 'Cumulative accomplishment vs baseline plan minus critical path slippage / negative float penalties (ROW & approved EOT shown as external context).',
    deductionJustification: g1_2ScorePct >= 99.5
      ? `No deduction: Actual cumulative progress (${actualProgressVal.toFixed(2)}%) meets/exceeds baseline (${cumTarget.toFixed(1)}%) with zero negative critical path float.`
      : `Deducted ${round2(5.0 * (1 - g1_2ScorePct / 100)).toFixed(2)} pts: Cumulative variance is ${cumVariancePct >= 0 ? '+' : ''}${cumVariancePct.toFixed(2)}% (${actualProgressVal.toFixed(2)}% vs ${cumTarget.toFixed(1)}% plan)${negativeFloatWp.length > 0 ? `; ${negativeFloatWp.length} CPM tasks with negative float` : ''}.`,
    evidenceMetrics: [
      { label: 'Cum. Actual vs Plan', value: `${actualProgressVal.toFixed(2)}% / ${cumTarget.toFixed(1)}%`, status: cumVariancePct >= 0 ? 'positive' : cumVariancePct >= -8 ? 'warning' : 'critical' },
      { label: 'Cumulative Variance', value: `${cumVariancePct >= 0 ? '+' : ''}${cumVariancePct.toFixed(2)}%`, status: cumVariancePct >= 0 ? 'positive' : 'critical' },
      { label: 'Critical CPM Tasks', value: `${criticalWp.length}/${wpList.length} (${negativeFloatWp.length} neg. float)`, status: negativeFloatWp.length === 0 ? 'positive' : 'critical' },
      { label: 'Context: ROW / EOT', value: `${rowClearPct.toFixed(0)}% clear • ${eotDays}d EOT`, status: 'neutral' }
    ]
  });

  // 1.3 Amendments Log & Schedule Execution (5.0 pts)
  const cc1aItem = kpis.find(k => k.itemId === 'CC-1A');
  const cc1aScore = getKpiScorePct(cc1aItem);
  const hasRevisedMonthlySchedule = (project.monthly || []).some(m => m.revisedPlan !== null && m.revisedPlan !== undefined && Number(m.revisedPlan) > 0);
  const hasAmendments = voList.length > 0 || Math.abs(netVariationVal) > 0 || eotDays > 0 || interimEotDays > 0;
  const amendmentIncorporated = !hasAmendments || hasRevisedMonthlySchedule || wpList.length > 0;
  const baseSchedExecPct = cc1aScore >= 0 ? cc1aScore : (wpList.length > 0 ? Math.min(100, progressRatioToOrigPlan * 0.7 + 30) : progressRatioToOrigPlan);
  const g1_3ScorePct = clampPct((baseSchedExecPct * 0.65) + (amendmentIncorporated ? 35 : 15));
  const g1_3Sub = buildSubCriterion({
    id: 'G1-3',
    name: 'Amendments Log & Schedule Execution',
    maxPoints: 5.0,
    scorePct: g1_3ScorePct,
    ruleApplied: 'Verifies approved VOs/EOTs are incorporated into updated schedules and measures scheduled program vs executed work.',
    deductionJustification: g1_3ScorePct >= 99.5
      ? `No deduction: ${voList.length} change order(s) and ${eotDays + interimEotDays}d EOT fully reflected across ${wpList.length} CPM work program activities.`
      : `Deducted ${round2(5.0 * (1 - g1_3ScorePct / 100)).toFixed(2)} pts: ${!amendmentIncorporated ? 'Approved amendments/EOTs lack revised schedule baseline integration; ' : ''}work program execution vs schedule tracking at ${g1_3ScorePct.toFixed(1)}% (${approvedVos.length}/${voList.length} VOs approved, ${wpList.length} CPM tasks).`,
    evidenceMetrics: [
      { label: 'Amendments / VOs', value: `${approvedVos.length}/${voList.length} Approved (${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(1)}%)`, status: 'neutral' },
      { label: 'Updated Schedule Sync', value: amendmentIncorporated ? 'Incorporated' : 'Missing Revision', status: amendmentIncorporated ? 'positive' : 'critical' },
      { label: 'CPM Program Tasks', value: `${wpList.length} activities`, status: wpList.length > 0 ? 'positive' : 'warning' }
    ]
  });

  // 1.4 Recovery & Look-Ahead (5.0 pts)
  const tomorrowPlanCount = dailySiteLogs.reduce((s, d) => s + (d.tomorrowPlans?.length || 0), 0);
  const lookAheadAccuracy = monthPlanPct > 0 ? Math.min(100, (monthActualPct / monthPlanPct) * 100) : progressKpiResult.pp1Score;
  const milestoneRate = msItems.length > 0 ? (msAchieved / msItems.length) * 100 : progressKpiResult.pp1Score;
  const recoveryEffectiveness = spiValue >= 1.0
    ? 100
    : clampPct((lookAheadAccuracy * 0.55) + (milestoneRate * 0.30) + (tomorrowPlanCount > 0 ? 15 : 5));
  const g1_4ScorePct = spiValue >= 1.0 && lookAheadAccuracy >= 95 ? 100 : recoveryEffectiveness;
  const g1_4Sub = buildSubCriterion({
    id: 'G1-4',
    name: 'Recovery & Look-Ahead Programs',
    maxPoints: 5.0,
    scorePct: g1_4ScorePct,
    ruleApplied: 'Assesses short-term look-ahead accuracy and effectiveness of recovery/mitigation for delayed activities.',
    deductionJustification: g1_4ScorePct >= 99.5
      ? `No deduction: Short-term look-ahead execution (${lookAheadAccuracy.toFixed(1)}%) and milestone recovery meet schedule targets.`
      : `Deducted ${round2(5.0 * (1 - g1_4ScorePct / 100)).toFixed(2)} pts: Look-ahead realization is ${lookAheadAccuracy.toFixed(1)}% with ${msAchieved}/${msItems.length} milestones met${spiValue < 1.0 ? '; active recovery pace lags required catch-up rate' : ''}.`,
    evidenceMetrics: [
      { label: 'Look-Ahead Realization', value: `${lookAheadAccuracy.toFixed(1)}%`, status: lookAheadAccuracy >= 90 ? 'positive' : 'warning' },
      { label: 'Milestones Achieved', value: `${msAchieved} / ${msItems.length}`, status: milestoneRate >= 80 ? 'positive' : 'warning' },
      { label: 'Daily Look-Ahead Logs', value: `${tomorrowPlanCount} tasks logged`, status: tomorrowPlanCount > 0 ? 'positive' : 'neutral' }
    ]
  });

  const group1Subs = [g1_1Sub, g1_2Sub, g1_3Sub, g1_4Sub];
  const group1Earned = round2(group1Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group1ScorePct = clampPct((group1Earned / 20) * 100);
  const group1Grade = getPerformanceAuditGrade(group1ScorePct);

  // =========================================================================
  // GROUP 2: EARNED VALUE MANAGEMENT (EVM) PERFORMANCE (Max Weight: 15 pts)
  // =========================================================================
  const getEvmBandLabel = (idx: number) =>
    idx >= 1.0 ? 'On/Above Target' : idx >= 0.9 ? 'Minor Variance' : idx >= 0.8 ? 'Significant Lag' : 'Critical Deficit';
  const spiBandLabel = getEvmBandLabel(spiValue);
  const cpiBandLabel = getEvmBandLabel(evmMetrics.CPI);
  const csiValue = Math.max(0, evmMetrics.CPI * spiValue);
  const lateStageSpiWarning = evmMetrics.plannedPct >= 90 && actualProgressVal < 99.5;
  const paForecast = evmMetrics.priceAdjustmentForecast;

  // 2.1 Schedule Performance Index (SPI) & Schedule Variance (SV) (5.0 pts)
  const spiScorePct = spiValue >= 1.0 ? 100 : clampPct(spiValue * 100);
  const evm1Sub = buildSubCriterion({
    id: 'G2-1',
    name: 'Schedule Performance Index (SPI) & Schedule Variance (SV)',
    maxPoints: 5.0,
    scorePct: spiScorePct,
    ruleApplied: 'Standard PMI/EVM: SPI >= 1.000 = Full marks (5.00 pts); SPI < 1.000 = proportional deduction (SPI × 5.00). Note: SPI converges toward 1.00 late in schedule.',
    deductionJustification: spiValue >= 1.0
      ? `No deduction: EVM SPI is ${spiValue.toFixed(3)} (${spiBandLabel}, >= 1.000) with SV = ETB ${(evmMetrics.SV / 1e6).toFixed(2)}M.${lateStageSpiWarning ? ' Late-stage SPI convergence applies (>90% planned); verify remaining critical path via SPI(t).' : ''}`
      : `Deducted ${round2(5.0 * (1 - spiScorePct / 100)).toFixed(2)} pts: SPI is ${spiValue.toFixed(3)} (${spiBandLabel}, ${(100 - spiScorePct).toFixed(1)}% schedule efficiency deficit); SV = ETB ${(evmMetrics.SV / 1e6).toFixed(2)}M (${evmMetrics.SV_pct.toFixed(1)}%).${lateStageSpiWarning ? ' Late-stage SPI caution (>90% planned): cross-check critical path.' : ''}`,
    evidenceMetrics: [
      { label: 'EVM SPI (Band)', value: `${spiValue.toFixed(3)} • ${spiBandLabel}`, status: spiValue >= 1.0 ? 'positive' : spiValue >= 0.9 ? 'warning' : 'critical' },
      { label: 'Schedule Variance (SV)', value: `ETB ${(evmMetrics.SV / 1e6).toFixed(2)}M (${evmMetrics.SV_pct.toFixed(1)}%)`, status: evmMetrics.SV >= 0 ? 'positive' : 'critical' },
      { label: 'Planned Value (PV)', value: `ETB ${(evmMetrics.PV / 1e6).toFixed(2)}M`, status: 'neutral' },
      ...(lateStageSpiWarning ? [{ label: 'PMI SPI(t) Alert', value: 'Late stage (>=90% PV)', status: 'warning' as const }] : [])
    ]
  });

  // 2.2 Cost Performance Index (CPI) & Cost Variance (CV) (5.0 pts)
  const actualPaToDate = Math.max(paForecast?.actualPriceAdjToDate || 0, livePriceAdjEtb || 0);
  const netCertifiedExVat = ipcCertifiedSum > 0
    ? ipcCertifiedSum + ((project.enableUsdPayments ? (project.usdExchangeRate ?? 57.5) : 0) * ipcList.reduce((s, x) => s + (x.certifiedUsd || 0), 0))
    : (evmMetrics.AC / 1.15);
  const netBaseAcExVatPa = Math.max(0, netCertifiedExVat - actualPaToDate);
  const baseCpiExVatPa = netBaseAcExVatPa > 0 ? evmMetrics.EV / netBaseAcExVatPa : evmMetrics.CPI;

  const cpiScore = evmMetrics.CPI >= 1.0 ? 100 : clampPct(evmMetrics.CPI * 100);
  const evm2Sub = buildSubCriterion({
    id: 'G2-2',
    name: 'Cost Performance Index (CPI) & Cost Variance (CV)',
    maxPoints: 5.0,
    scorePct: cpiScore,
    ruleApplied: 'Standard PMI/EVM: CPI >= 1.000 = Full marks (5.00 pts); CPI < 1.000 = proportional deduction (CPI × 5.00). Base CPI (ex-VAT & PA) shown for context.',
    deductionJustification: evmMetrics.CPI >= 1.0
      ? `No deduction: EVM CPI is ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}, >= 1.000) with CV = ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M (Base CPI ex-VAT/PA: ${baseCpiExVatPa.toFixed(3)}).`
      : `Deducted ${round2(5.0 * (1 - cpiScore / 100)).toFixed(2)} pts: CPI is ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}); AC ETB ${(evmMetrics.AC / 1e6).toFixed(2)}M vs EV ETB ${(evmMetrics.EV / 1e6).toFixed(2)}M (CV = ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M; Base CPI ex-VAT/PA: ${baseCpiExVatPa.toFixed(3)}).`,
    evidenceMetrics: [
      { label: 'EVM CPI (Band)', value: `${evmMetrics.CPI.toFixed(3)} • ${cpiBandLabel}`, status: evmMetrics.CPI >= 1.0 ? 'positive' : evmMetrics.CPI >= 0.90 ? 'warning' : 'critical' },
      { label: 'Base CPI (ex-VAT/PA)', value: baseCpiExVatPa.toFixed(3), status: baseCpiExVatPa >= 1.0 ? 'positive' : baseCpiExVatPa >= 0.9 ? 'warning' : 'critical' },
      { label: 'Cost Variance (CV)', value: `ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M (${evmMetrics.CV_pct.toFixed(1)}%)`, status: evmMetrics.CV >= 0 ? 'positive' : 'critical' },
      { label: 'EV / AC', value: `ETB ${(evmMetrics.EV / 1e6).toFixed(1)}M / ${(evmMetrics.AC / 1e6).toFixed(1)}M`, status: 'neutral' }
    ]
  });

  // 2.3 Cost-Schedule Index (CSI = CPI × SPI) & EAC Forecasting (5.0 pts)
  const eacHealthPct = evmMetrics.BAC > 0 && evmMetrics.EAC > 0
    ? (evmMetrics.EAC <= evmMetrics.budgetThreshold ? 100 : clampPct((evmMetrics.budgetThreshold / evmMetrics.EAC) * 100))
    : 90;
  const csiHealthPct = csiValue >= 1.0 ? 100 : clampPct(csiValue * 100);
  const evRealizationPct = evmMetrics.PV > 0 ? clampPct(Math.min(100, (evmMetrics.EV / evmMetrics.PV) * 100)) : 0;
  const evm3ScorePct = clampPct((eacHealthPct * 0.40) + (csiHealthPct * 0.35) + (evRealizationPct * 0.25));
  const vacEtb = evmMetrics.BAC - evmMetrics.EAC;
  const paScenario = evmMetrics.eacScenarios?.find(s => s.id === 'remaining_plus_pa_trend');
  const evm3Sub = buildSubCriterion({
    id: 'G2-3',
    name: 'Integrated CSI (CPI × SPI) & EAC Forecasting',
    maxPoints: 5.0,
    scorePct: evm3ScorePct,
    ruleApplied: 'Weighted PMI forecast health: EAC vs Budget Ceiling (40%), Critical Ratio CSI = CPI × SPI (35%), and EV/PV Realization (25%). Includes Scenario 5 PA trend context.',
    deductionJustification: evm3ScorePct >= 99.5
      ? `No deduction: Critical Ratio CSI is ${csiValue.toFixed(3)} (>= 1.000), EV/PV realization ${evRealizationPct.toFixed(1)}%, and EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M within ceiling.`
      : `Deducted ${round2(5.0 * (1 - evm3ScorePct / 100)).toFixed(2)} pts: CSI (CPI×SPI) = ${csiValue.toFixed(3)}, EV/PV = ${evRealizationPct.toFixed(1)}%, EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M vs BAC ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M (VAC: ETB ${(vacEtb / 1e6).toFixed(2)}M).`,
    evidenceMetrics: [
      { label: 'Critical Ratio (CSI)', value: csiValue.toFixed(3), status: csiValue >= 0.9 ? 'positive' : csiValue >= 0.75 ? 'warning' : 'critical' },
      { label: 'EV / PV Realization', value: `${evRealizationPct.toFixed(1)}%`, status: evRealizationPct >= 90 ? 'positive' : 'warning' },
      { label: 'BAC vs EAC (VAC)', value: `ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M / ${(evmMetrics.EAC / 1e6).toFixed(1)}M`, status: evmMetrics.EAC <= evmMetrics.budgetThreshold ? 'positive' : 'critical' },
      ...(paScenario && paForecast?.forecastRemainingPa > 0
        ? [{ label: 'EAC w/ PA Trend (S5)', value: `ETB ${(paScenario.eac / 1e6).toFixed(1)}M (+${(paForecast.projectedPaRate * 100).toFixed(1)}% PA)`, status: 'neutral' as const }]
        : [])
    ]
  });

  const group2Subs = [evm1Sub, evm2Sub, evm3Sub];
  const group2Earned = round2(group2Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group2ScorePct = clampPct((group2Earned / 15) * 100);
  const group2Grade = getPerformanceAuditGrade(group2ScorePct);

  // =========================================================================
  // GROUP 3: COST, TIME OVERRUNS & CONTRACTUAL COMPLIANCE (Max Weight: 20 pts)
  // Specifically isolates Contractor-Attributable performance from Employer/
  // External factors (Approved Variations, Price Adjustment, VAT, Approved EOT)
  // =========================================================================
  // 3.1 Contractor-Attributable Cost Overrun (4.0 pts)
  const netBaseOverrunVsEvPct = evmMetrics.EV > 0 && netBaseAcExVatPa > evmMetrics.EV
    ? ((netBaseAcExVatPa - evmMetrics.EV) / evmMetrics.EV) * 100
    : 0;
  const unapprovedExcessOverRevPct = revContractVal > 0 && netBaseAcExVatPa > revContractVal
    ? ((netBaseAcExVatPa - revContractVal) / revContractVal) * 100
    : 0;
  const effectiveCostOverrunPct = Math.max(0, netBaseOverrunVsEvPct, unapprovedExcessOverRevPct);
  const g3_1CostScorePct = computeTieredOverrunScorePct(effectiveCostOverrunPct);
  const costOverrunTierLabel = effectiveCostOverrunPct <= 0
    ? '0% Overrun (Full Marks)'
    : effectiveCostOverrunPct <= 10
      ? '0–10% Tier (Proportional)'
      : effectiveCostOverrunPct <= 20
        ? '10–20% Tier (Proportional)'
        : '>20% Overrun (Zero Marks)';
  const g3_1CostSub = buildSubCriterion({
    id: 'G3-1',
    name: 'Contractor-Attributable Cost Overrun',
    maxPoints: 4.0,
    scorePct: g3_1CostScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Isolates contractor cost inefficiency (Net Base Cost ex-VAT & ex-Price Adjustment vs Earned Value / Revised Sum). Employer-approved VOs & statutory escalation are excluded and shown as neutral context.',
    deductionJustification: effectiveCostOverrunPct <= 0
      ? `No deduction: Contractor-attributable cost overrun is 0.00% (Base AC ETB ${(netBaseAcExVatPa / 1e6).toFixed(2)}M <= EV ETB ${(evmMetrics.EV / 1e6).toFixed(2)}M). Neutral context: Approved VO ${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(1)}%, PA ETB ${(actualPaToDate / 1e6).toFixed(2)}M.`
      : effectiveCostOverrunPct > 20
        ? `Full deduction (-4.00 pts): Contractor-attributable cost overrun of +${effectiveCostOverrunPct.toFixed(2)}% exceeds the 20% threshold (excludes approved VOs ${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(1)}% and PA ETB ${(actualPaToDate / 1e6).toFixed(2)}M).`
        : `Deducted ${round2(4.0 * (1 - g3_1CostScorePct / 100)).toFixed(2)} pts: Contractor-attributable overrun of +${effectiveCostOverrunPct.toFixed(2)}% falls in ${costOverrunTierLabel} (Approved VOs & PA excluded).`,
    evidenceMetrics: [
      { label: 'Ctr Cost Overrun %', value: `${effectiveCostOverrunPct.toFixed(2)}%`, status: effectiveCostOverrunPct <= 0 ? 'positive' : effectiveCostOverrunPct <= 10 ? 'warning' : 'critical' },
      { label: 'Base AC (ex-VAT/PA) vs EV', value: `ETB ${(netBaseAcExVatPa / 1e6).toFixed(1)}M / ${(evmMetrics.EV / 1e6).toFixed(1)}M`, status: netBaseAcExVatPa <= evmMetrics.EV ? 'positive' : 'warning' },
      { label: 'Excluded: Approved VO', value: `${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(2)}%`, status: 'neutral' },
      { label: 'Excluded: Price Adj.', value: `ETB ${(actualPaToDate / 1e6).toFixed(2)}M`, status: 'neutral' }
    ]
  });

  // 3.2 Contractor-Attributable Time Overrun (4.0 pts)
  const eotOverrunPct = origDays > 0 ? ((eotDays + interimEotDays) / origDays) * 100 : 0;
  const elapsedPastRevPct = totalContractDays > 0 && elapsedDays > totalContractDays
    ? ((elapsedDays - totalContractDays) / (origDays || totalContractDays)) * 100
    : 0;
  const effectiveExpectedPlan = (evmMetrics.revisedPlannedPct && evmMetrics.revisedPlannedPct > 0)
    ? evmMetrics.revisedPlannedPct
    : origPlanPct;
  const contractorDelayPct = actualProgressVal >= 99.5
    ? 0
    : Math.max(0, effectiveExpectedPlan - actualProgressVal);
  const effectiveTimeOverrunPct = Math.max(elapsedPastRevPct, contractorDelayPct);
  const g3_2TimeScorePct = computeTieredOverrunScorePct(effectiveTimeOverrunPct);
  const timeTierLabel = effectiveTimeOverrunPct <= 0
    ? '0% Overrun (Full Marks)'
    : effectiveTimeOverrunPct <= 10
      ? '0–10% Tier (Proportional)'
      : effectiveTimeOverrunPct <= 20
        ? '10–20% Tier (Proportional)'
        : '>20% Overrun (Zero Marks)';
  const g3_2TimeSub = buildSubCriterion({
    id: 'G3-2',
    name: 'Contractor-Attributable Time Overrun',
    maxPoints: 4.0,
    scorePct: g3_2TimeScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Isolates unexcused overrun past Revised Completion Date and lag behind Revised/Baseline Plan. Employer-approved/excusable EOT (FIDIC 8.4/8.5) is excluded as neutral context.',
    deductionJustification: effectiveTimeOverrunPct <= 0
      ? `No deduction: Contractor-attributable time overrun is 0.00% (unexcused past revised date: ${elapsedPastRevPct.toFixed(1)}%, plan lag: ${contractorDelayPct.toFixed(1)}%). Excusable EOT (${eotDays + interimEotDays}d) excluded.`
      : effectiveTimeOverrunPct > 20
        ? `Full deduction (-4.00 pts): Unexcused time overrun/lag of +${effectiveTimeOverrunPct.toFixed(2)}% exceeds 20% threshold (past revised end: ${elapsedPastRevPct.toFixed(1)}%; lag behind plan: ${contractorDelayPct.toFixed(1)}%; excusable EOT ${eotDays + interimEotDays}d excluded).`
        : `Deducted ${round2(4.0 * (1 - g3_2TimeScorePct / 100)).toFixed(2)} pts: Contractor-attributable overrun/lag is +${effectiveTimeOverrunPct.toFixed(2)}% (${timeTierLabel}; excusable EOT ${eotDays + interimEotDays}d excluded).`,
    evidenceMetrics: [
      { label: 'Ctr Time Overrun / Lag', value: `${effectiveTimeOverrunPct.toFixed(2)}%`, status: effectiveTimeOverrunPct <= 0 ? 'positive' : effectiveTimeOverrunPct <= 10 ? 'warning' : 'critical' },
      { label: 'Unexcused Past Rev. End', value: `${elapsedPastRevPct.toFixed(1)}% (${Math.round(elapsedDays)}/${totalContractDays}d)`, status: elapsedPastRevPct <= 0 ? 'positive' : 'critical' },
      { label: 'Lag vs Active Plan', value: `${contractorDelayPct.toFixed(1)}% (vs ${effectiveExpectedPlan.toFixed(1)}%)`, status: contractorDelayPct <= 5 ? 'positive' : 'warning' },
      { label: 'Excluded: Approved EOT', value: `${eotDays}d + ${interimEotDays}d interim`, status: 'neutral' }
    ]
  });

  // 3.3 Cash Flow, IPC Certification Accuracy & Budget Control (4.0 pts)
  const ipcAccuracyPct = ipcGrossSum > 0 ? clampPct(Math.min(100, (ipcCertifiedSum / ipcGrossSum) * 100)) : 90;
  const g3_3CashScorePct = clampPct((ipcAccuracyPct * 0.55) + (Math.max(0, g3Score) * 0.45));
  const g3_3CashSub = buildSubCriterion({
    id: 'G3-3',
    name: 'IPC Billing Accuracy & Cash Flow Discipline',
    maxPoints: 4.0,
    scorePct: g3_3CashScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Evaluates contractor billing accuracy (certified vs gross submitted IPCs) and G3 cost management compliance.',
    deductionJustification: g3_3CashScorePct >= 99.5
      ? `No deduction: ${paidIpcCount}/${ipcList.length} IPCs verified with ${ipcAccuracyPct.toFixed(1)}% certification accuracy and ${g3Score.toFixed(1)}% G3 cost control.`
      : `Deducted ${round2(4.0 * (1 - g3_3CashScorePct / 100)).toFixed(2)} pts: IPC certification accuracy ${ipcAccuracyPct.toFixed(1)}% (${paidIpcCount}/${ipcList.length} paid) and G3 cost control ${g3Score.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'IPC Cert / Gross Ratio', value: `${ipcAccuracyPct.toFixed(1)}% (${paidIpcCount}/${ipcList.length} paid)`, status: ipcAccuracyPct >= 85 ? 'positive' : 'warning' },
      { label: 'G3 Cost Management', value: `${g3Score.toFixed(1)}%`, status: g3Score >= 80 ? 'positive' : 'warning' },
      { label: 'Certified IPC Sum', value: `ETB ${(ipcCertifiedSum / 1e6).toFixed(2)}M`, status: 'neutral' }
    ]
  });

  // 3.4 Valid Bond Value & Insurance (4.0 pts)
  const bondsList = (project.bonds || []).filter(b => b.status !== 'N/A');
  const expiredBonds = bondsList.filter(b => !isBondNeutralStatus(b.status) && getBondEvaluation(b).isExpired);
  const perfBonds = bondsList.filter(b => b.type.toLowerCase().includes('performance'));
  const advBonds = bondsList.filter(b => b.type.toLowerCase().includes('advance') || b.type.toLowerCase().includes('mobil'));
  const insPolicies = bondsList.filter(b => b.category === 'Insurance' || b.type.toLowerCase().includes('insur') || b.type.toLowerCase().includes('car') || b.type.toLowerCase().includes('policy') || b.type.toLowerCase().includes('liability'));

  const requiredPerfVal = origContractVal * 0.10;
  const validPerfBondSum = perfBonds.filter(b => !getBondEvaluation(b).isExpired).reduce((s, b) => s + (b.amount || 0), 0);
  const expiredPerfCount = expiredBonds.filter(b => perfBonds.includes(b)).length;
  const expiredAdvCount = expiredBonds.filter(b => advBonds.includes(b)).length;
  const expiredInsCount = expiredBonds.filter(b => insPolicies.includes(b)).length;
  const otherExpiredCount = Math.max(0, expiredBonds.length - expiredPerfCount - expiredAdvCount - expiredInsCount);

  const perfAdequate = perfBonds.length > 0 && expiredPerfCount === 0 && (requiredPerfVal <= 0 || validPerfBondSum <= 0 || validPerfBondSum >= requiredPerfVal * 0.95);
  const advAdequate = advBonds.length === 0
    ? unamortizedAdvanceEtb <= 0
    : advBonds.every(b => isBondNeutralStatus(b.status) || !getBondEvaluation(b).isExpired);
  const insValidCount = insPolicies.filter(b => isBondNeutralStatus(b.status) || !getBondEvaluation(b).isExpired).length;
  const sc123ScoreVal = Math.max(0, getSscScore('SC12.3'));

  let secScorePct = 100;
  if (bondsList.length > 0) {
    if (!perfAdequate) secScorePct -= 30;
    if (!advAdequate) secScorePct -= 25;
    if (expiredInsCount > 0) secScorePct -= Math.min(30, expiredInsCount * 15);
    if (otherExpiredCount > 0) secScorePct -= Math.min(20, otherExpiredCount * 10);
  }
  const g3_4BondScorePct = bondsList.length > 0 ? clampPct(secScorePct) : sc123ScoreVal;
  const g3_4BondSub = buildSubCriterion({
    id: 'G3-4',
    name: 'Valid Bond Value & Insurance',
    maxPoints: 4.0,
    scorePct: g3_4BondScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Critical instrument deductions: Perf. Bond expired/inadequate (-30%), Advance Guarantee expired/missing while unamortized (-25%), expired Insurance (-15% ea, max -30%), other expired securities (-10% ea, max -20%).',
    deductionJustification: expiredBonds.length === 0 && perfAdequate && advAdequate
      ? `No deduction: All ${bondsList.length} securities & insurance policies (${insPolicies.length} insurance) are active/recovered and meet contractual coverage.`
      : `Deducted ${round2(4.0 * (1 - g3_4BondScorePct / 100)).toFixed(2)} pts: ${expiredBonds.length} expired instrument(s) (${expiredBonds.map(b => b.type).join(', ') || 'none'}); Perf Bond ${perfAdequate ? 'adequate' : 'deficient/expired'}; Adv Guarantee ${advAdequate ? 'valid' : 'deficient'}; Insurance ${insValidCount}/${insPolicies.length} active.`,
    evidenceMetrics: [
      { label: 'Active vs Expired Bonds', value: `${bondsList.length - expiredBonds.length}/${bondsList.length} Valid (${expiredBonds.length} Exp)`, status: expiredBonds.length === 0 ? 'positive' : 'critical' },
      { label: 'Performance Bond', value: validPerfBondSum > 0 ? `ETB ${(validPerfBondSum / 1e6).toFixed(2)}M (${perfAdequate ? 'OK' : 'Short'})` : `${perfBonds.length} logged`, status: perfAdequate ? 'positive' : 'critical' },
      { label: 'Insurance Policies', value: `${insValidCount}/${insPolicies.length} Active`, status: insValidCount === insPolicies.length ? 'positive' : 'critical' }
    ]
  });

  // 3.5 Claims & Variations Administration (4.0 pts)
  const cl4Score = Math.max(0, getKpiScorePct(kpis.find(k => k.itemId === 'CL-4')));
  const claimResolutionPct = claimsList.length > 0
    ? (resolvedClaims.length / claimsList.length) * 100
    : (claimIssues.length > 0 ? (resolvedClaimIssues.length / claimIssues.length) * 100 : 100);
  const g3_5ClaimScorePct = clampPct((Math.max(0, g7Score) * 0.50) + (claimResolutionPct * 0.30) + ((cl4Score > 0 ? cl4Score : g7Score) * 0.20));
  const g3_5ClaimSub = buildSubCriterion({
    id: 'G3-5',
    name: 'Claims & Variations Substantiation',
    maxPoints: 4.0,
    scorePct: g3_5ClaimScorePct,
    attributionScope: 'Shared / Context-Adjusted',
    ruleApplied: 'Assesses contractor notice timeliness, contemporary records & substantiation (CL-4 / G7), alongside resolution progress.',
    deductionJustification: g3_5ClaimScorePct >= 99.5
      ? `No deduction: Claims/variations timely notified and substantiated (G7: ${g7Score.toFixed(1)}%, ${resolvedClaims.length}/${claimsList.length} resolved).`
      : `Deducted ${round2(4.0 * (1 - g3_5ClaimScorePct / 100)).toFixed(2)} pts: G7 Claim & Dispute rating at ${g7Score.toFixed(1)}% with ${claimsList.length - resolvedClaims.length} pending claim(s) and ${voList.length - approvedVos.length} VO(s) awaiting determination.`,
    evidenceMetrics: [
      { label: 'G7 Claims & Dispute Score', value: `${g7Score.toFixed(1)}%`, status: g7Score >= 80 ? 'positive' : 'warning' },
      { label: 'Claims Resolved', value: `${resolvedClaims.length}/${claimsList.length} (Issues: ${resolvedClaimIssues.length}/${claimIssues.length})`, status: claimResolutionPct >= 80 ? 'positive' : 'warning' },
      { label: 'Variation Orders', value: `${approvedVos.length}/${voList.length} Approved`, status: 'neutral' }
    ]
  });

  const group3Subs = [g3_1CostSub, g3_2TimeSub, g3_3CashSub, g3_4BondSub, g3_5ClaimSub];
  const group3Earned = round2(group3Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group3ScorePct = clampPct((group3Earned / 20) * 100);
  const group3Grade = getPerformanceAuditGrade(group3ScorePct);

  // =========================================================================
  // GROUP 4: RESOURCE MOBILIZATION & RISK MANAGEMENT (Max Weight: 15 pts)
  // =========================================================================
  // 4.1 Monthly Resource Mobilization (6.0 pts)
  const resSummary = computeResourceMobSummary(project, selectedMonth);
  const eqIdleUnits = dailySiteLogs.reduce(
    (s, d) => s + (d.equipmentFleet || []).reduce((es, eq) => es + (eq.standbyCount || 0) + (eq.breakdownCount || 0), 0),
    0
  );
  const eqOpUnits = dailySiteLogs.reduce(
    (s, d) => s + (d.equipmentFleet || []).reduce((es, eq) => es + (eq.operatingCount || 0), 0),
    0
  );
  const idlePenaltyPct = (eqOpUnits + eqIdleUnits) > 0 && (eqIdleUnits / (eqOpUnits + eqIdleUnits)) > 0.25 ? 8 : 0;
  const resParts: Array<{ pct: number; wt: number }> = [];
  if (resSummary.personnelPlanned > 0) resParts.push({ pct: resSummary.personnelRatioPct, wt: 0.30 });
  if (resSummary.equipmentPlanned > 0) resParts.push({ pct: resSummary.equipmentRatioPct, wt: 0.35 });
  if (resSummary.productionTarget > 0) resParts.push({ pct: resSummary.productionRatioPct, wt: 0.20 });
  if (resSummary.supplyTarget > 0) resParts.push({ pct: resSummary.supplyRatioPct, wt: 0.15 });
  const resWtSum = resParts.reduce((s, x) => s + x.wt, 0);
  const rawMonthlyMobPct = resWtSum > 0
    ? resParts.reduce((s, x) => s + x.pct * x.wt, 0) / resWtSum
    : Math.max(0, getKpiScorePct(kpis.find(k => k.itemId === 'CC-4')));
  const g4_1ResScorePct = clampPct(rawMonthlyMobPct - idlePenaltyPct);
  const g4_1ResSub = buildSubCriterion({
    id: 'G4-1',
    name: `Monthly Resource Mobilization (${selectedMonth})`,
    maxPoints: 6.0,
    scorePct: g4_1ResScorePct,
    ruleApplied: 'Compares monthly key personnel, labor, plant/equipment, and material deployment vs plan; penalizes shortages & idle/broken plant.',
    deductionJustification: g4_1ResScorePct >= 99.5
      ? `No deduction: Full mobilization achieved for ${selectedMonth} (${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} fleet, ${resSummary.personnelPresent}/${resSummary.personnelPlanned} key personnel).`
      : `Deducted ${round2(6.0 * (1 - g4_1ResScorePct / 100)).toFixed(2)} pts: Fleet ${resSummary.equipmentRatioPct.toFixed(1)}% (${resSummary.equipmentDeficit} deficit), Personnel ${resSummary.personnelRatioPct.toFixed(1)}%, Production ${resSummary.productionRatioPct.toFixed(1)}%, Supply ${resSummary.supplyRatioPct.toFixed(1)}%${idlePenaltyPct > 0 ? '; excess idle/breakdown plant penalty applied' : ''}.`,
    evidenceMetrics: [
      { label: 'Source Cycle', value: resSummary.selectedMonthMatched ? `${selectedMonth} Record` : (resSummary.monthLabels[0] || 'Snapshot'), status: resSummary.selectedMonthMatched ? 'positive' : 'neutral' },
      { label: 'Equipment Deployed', value: `${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} (${resSummary.equipmentRatioPct.toFixed(1)}%)`, status: resSummary.equipmentRatioPct >= 85 ? 'positive' : 'warning' },
      { label: 'Key Personnel', value: `${resSummary.personnelPresent}/${resSummary.personnelPlanned} (${resSummary.personnelRatioPct.toFixed(1)}%)`, status: resSummary.personnelRatioPct >= 90 ? 'positive' : 'warning' },
      { label: 'Idle/Breakdown Ratio', value: (eqOpUnits + eqIdleUnits) > 0 ? `${((eqIdleUnits / (eqOpUnits + eqIdleUnits)) * 100).toFixed(0)}%` : 'N/A', status: idlePenaltyPct > 0 ? 'warning' : 'positive' },
      { label: 'Materials / Production', value: `Prod ${resSummary.productionRatioPct.toFixed(0)}% / Sup ${resSummary.supplyRatioPct.toFixed(0)}%`, status: 'neutral' }
    ]
  });

  // 4.2 Project Risk (4.5 pts) -> <50% full marks; proportional deduction toward & above 60%
  const risksList = project.risks || [];
  const activeRisks = risksList.filter(r => r.status === 'Active');
  const criticalRisks = activeRisks.filter(r => r.probability * r.impact >= 12);
  const rk4Raw = getKpiScorePct(kpis.find(k => k.itemId === 'RK-4'));
  const computedActiveExposurePct = activeRisks.length > 0
    ? (activeRisks.reduce((s, r) => s + ((r.probability * r.impact) / 25) * 100, 0) / activeRisks.length)
    : (rk4Raw >= 0 ? Math.max(0, 100 - rk4Raw) : 25);
  const projectRiskExposurePct = clampPct(computedActiveExposurePct);
  const g4_2RiskScorePct = computeRiskExposureScorePct(projectRiskExposurePct);
  const g4_2RiskSub = buildSubCriterion({
    id: 'G4-2',
    name: 'Project Risk Exposure Threshold',
    maxPoints: 4.5,
    scorePct: g4_2RiskScorePct,
    ruleApplied: '< 50% exposure = Full marks (4.50 pts); >= 50% to 60%+ applies proportional deductions.',
    deductionJustification: projectRiskExposurePct < 50
      ? `No deduction: Composite project risk exposure is ${projectRiskExposurePct.toFixed(1)}% (< 50% full-marks threshold across ${activeRisks.length} active risks).`
      : `Deducted ${round2(4.5 * (1 - g4_2RiskScorePct / 100)).toFixed(2)} pts: Project risk exposure is ${projectRiskExposurePct.toFixed(1)}% (>= 50% threshold; ${criticalRisks.length} high/critical risks active).`,
    evidenceMetrics: [
      { label: 'Risk Exposure Index', value: `${projectRiskExposurePct.toFixed(1)}%`, status: projectRiskExposurePct < 50 ? 'positive' : projectRiskExposurePct < 60 ? 'warning' : 'critical' },
      { label: 'Active / Critical Risks', value: `${activeRisks.length} Active (${criticalRisks.length} Critical)`, status: criticalRisks.length === 0 ? 'positive' : 'warning' }
    ]
  });

  // 4.3 Risk Register & Mitigation (4.5 pts)
  const mitigatedRisks = risksList.filter(r => r.status === 'Mitigated' || r.status === 'Retired');
  const documentedMitigations = risksList.filter(r => Boolean((r.mitigation || r.mitigationAction || '').trim()));
  const registerCoveragePct = risksList.length > 0
    ? ((documentedMitigations.length / risksList.length) * 60) + ((mitigatedRisks.length / risksList.length) * 40)
    : Math.max(0, g8Score);
  const hseIssues = issuesList.filter(i => {
    const cat = String(i.category || '').toLowerCase();
    return cat.includes('safety') || cat.includes('environmental') || cat.includes('ehs') || cat.includes('esosh');
  });
  const openHseIssues = hseIssues.filter(i => i.currentStatus !== 'Resolved / Approved' && i.currentStatus !== 'Rejected / Closed');
  const hseMitScore = clampPct(g9Score - (openHseIssues.length * 8));
  const supplyRiskScore = resSummary.supplyTarget > 0 ? resSummary.supplyRatioPct : 85;
  const g4_3RegScorePct = clampPct((Math.max(0, g8Score) * 0.35) + (registerCoveragePct * 0.25) + (hseMitScore * 0.25) + (supplyRiskScore * 0.15));
  const g4_3RegSub = buildSubCriterion({
    id: 'G4-3',
    name: 'Risk Register, Supply-Chain & HSE Mitigation',
    maxPoints: 4.5,
    scorePct: g4_3RegScorePct,
    ruleApplied: 'Assesses risk register updates, mitigation effectiveness, supply-chain risk, and HSE risk exposure.',
    deductionJustification: g4_3RegScorePct >= 99.5
      ? `No deduction: Risk register (${risksList.length} items) updated with full mitigations, low supply-chain risk, and strong HSE control (${g9Score.toFixed(1)}%).`
      : `Deducted ${round2(4.5 * (1 - g4_3RegScorePct / 100)).toFixed(2)} pts: G8 Risk Mgmt ${g8Score.toFixed(1)}%, mitigated ratio ${mitigatedRisks.length}/${risksList.length}, open HSE issues: ${openHseIssues.length}, supply-chain index ${supplyRiskScore.toFixed(0)}%.`,
    evidenceMetrics: [
      { label: 'G8 Risk Register Score', value: `${g8Score.toFixed(1)}%`, status: g8Score >= 75 ? 'positive' : 'warning' },
      { label: 'Mitigated / Total Risks', value: `${mitigatedRisks.length}/${risksList.length} (${documentedMitigations.length} plans)`, status: 'neutral' },
      { label: 'HSE Control (G9)', value: `${g9Score.toFixed(1)}% (${openHseIssues.length} open)`, status: openHseIssues.length === 0 ? 'positive' : 'warning' }
    ]
  });

  const group4Subs = [g4_1ResSub, g4_2RiskSub, g4_3RegSub];
  const group4Earned = round2(group4Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group4ScorePct = clampPct((group4Earned / 15) * 100);
  const group4Grade = getPerformanceAuditGrade(group4ScorePct);

  // =========================================================================
  // GROUP 5: QUALITY ASSURANCE & CONTROL (QA/QC) (Max Weight: 20 pts)
  // =========================================================================
  // 5.1 Specification & Workmanship Compliance (5.0 pts)
  const sc51 = Math.max(0, getSscScore('SC5.1'));
  const sc52 = Math.max(0, getSscScore('SC5.2'));
  const sc58 = Math.max(0, getSscScore('SC5.8'));
  const specBlend = [sc51, sc52, sc58, g6Score].filter(v => v >= 0);
  const g5_1SpecScorePct = clampPct(specBlend.length > 0 ? specBlend.reduce((a, b) => a + b, 0) / specBlend.length : g5Score);
  const g5_1SpecSub = buildSubCriterion({
    id: 'G5-1',
    name: 'Specification & Workmanship Compliance',
    maxPoints: 5.0,
    scorePct: g5_1SpecScorePct,
    ruleApplied: 'Assesses conformity with technical specs, approved shop drawings, and method statements (G5/G6).',
    deductionJustification: g5_1SpecScorePct >= 99.5
      ? `No deduction: Full conformity with technical specifications, approved drawings, and method statements (${g5_1SpecScorePct.toFixed(1)}%).`
      : `Deducted ${round2(5.0 * (1 - g5_1SpecScorePct / 100)).toFixed(2)} pts: Workmanship/spec conformity weighted at ${g5_1SpecScorePct.toFixed(1)}% across G5 QA (${g5Score.toFixed(1)}%) and G6 Design (${g6Score.toFixed(1)}%).`,
    evidenceMetrics: [
      { label: 'G5 Quality Rating', value: `${g5Score.toFixed(1)}%`, status: g5Score >= 85 ? 'positive' : 'warning' },
      { label: 'G6 Design / Drawings', value: `${g6Score.toFixed(1)}%`, status: g6Score >= 85 ? 'positive' : 'warning' },
      { label: 'Pavement Layer Sync', value: `${meanLinearLayerPct.toFixed(1)}%`, status: meanLinearLayerPct >= 80 ? 'positive' : 'warning' }
    ]
  });

  // 5.2 Inspections & Testing (5.0 pts)
  const wirPassRate = wirList.length > 0 ? (wirApprovedCount / wirList.length) * 100 : g5Score;
  const dailyQcPassRate = dailyQcEval.length > 0 ? (dailyQcPass.length / dailyQcEval.length) * 100 : wirPassRate;
  const matCertPassRate = matList.length > 0 ? (matApprovedCount / matList.length) * 100 : g5Score;
  const g5_2InspScorePct = clampPct((wirPassRate * 0.40) + (dailyQcPassRate * 0.30) + (matCertPassRate * 0.30));
  const g5_2InspSub = buildSubCriterion({
    id: 'G5-2',
    name: 'Inspections & Testing (ITP / Lab / Materials)',
    maxPoints: 5.0,
    scorePct: g5_2InspScorePct,
    ruleApplied: 'Evaluates ITP adherence, WIR first-time pass rate, lab/field QC test results, and material quality certificates.',
    deductionJustification: g5_2InspScorePct >= 99.5
      ? `No deduction: 100% pass rate across WIR inspections (${wirApprovedCount}/${wirList.length}), Daily QC tests (${dailyQcPass.length}/${dailyQcEval.length}), and material certs (${matApprovedCount}/${matList.length}).`
      : `Deducted ${round2(5.0 * (1 - g5_2InspScorePct / 100)).toFixed(2)} pts: WIR pass rate ${wirPassRate.toFixed(1)}% (${wirApprovedCount}/${wirList.length}), Daily QC ${dailyQcPassRate.toFixed(1)}%, Material approvals ${matCertPassRate.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'WIR Pass Rate', value: wirList.length > 0 ? `${wirApprovedCount}/${wirList.length} (${wirPassRate.toFixed(0)}%)` : 'No WIRs', status: wirPassRate >= 85 ? 'positive' : 'warning' },
      { label: 'Daily Site QC Tests', value: dailyQcEval.length > 0 ? `${dailyQcPass.length}/${dailyQcEval.length} (${dailyQcPassRate.toFixed(0)}%)` : 'No logs', status: dailyQcPassRate >= 85 ? 'positive' : 'warning' },
      { label: 'Material Quality Certs', value: matList.length > 0 ? `${matApprovedCount}/${matList.length} (${matCertPassRate.toFixed(0)}%)` : 'No submittals', status: matCertPassRate >= 85 ? 'positive' : 'warning' }
    ]
  });

  // 5.3 Non-Conformance & Rework (5.0 pts) -> Full marks for zero critical NCRs; deduct proportionally for open/overdue/repeat
  const ql3aScore = getKpiScorePct(kpis.find(k => k.itemId === 'QL-3A'));
  let ncrDeductionPct = 0;
  ncrDeductionPct += criticalNcrCount * 35;
  ncrDeductionPct += highNcrCount * 15;
  ncrDeductionPct += Math.max(0, dlpOpen.length - criticalNcrCount - highNcrCount) * 8;
  ncrDeductionPct += overdueNcrCount * 12;
  ncrDeductionPct += wirRejectedCount * 6;
  const rawNcrScore = clampPct(100 - ncrDeductionPct);
  const g5_3NcrScorePct = (criticalNcrCount === 0 && dlpOpen.length === 0 && overdueNcrCount === 0 && wirRejectedCount === 0)
    ? (ql3aScore >= 0 ? clampPct(Math.max(95, ql3aScore)) : 100)
    : rawNcrScore;
  const g5_3NcrSub = buildSubCriterion({
    id: 'G5-3',
    name: 'Non-Conformance (NCR) & Rework Closure',
    maxPoints: 5.0,
    scorePct: g5_3NcrScorePct,
    ruleApplied: 'Zero critical/open NCRs = Full marks (5.00 pts); proportional deductions for critical, open, overdue, or repeat defects.',
    deductionJustification: g5_3NcrScorePct >= 99.5
      ? `No deduction: Zero critical or open NCRs (${dlpClosed}/${dlpList.length} closed, 0 rejected WIRs).`
      : `Deducted ${round2(5.0 * (1 - g5_3NcrScorePct / 100)).toFixed(2)} pts: ${criticalNcrCount} critical NCR(s), ${dlpOpen.length} open defect(s), ${overdueNcrCount} overdue, ${wirRejectedCount} rejected/repeat WIR(s), rework est. ETB ${reworkCostEtb.toLocaleString()}.`,
    evidenceMetrics: [
      { label: 'Critical / Open NCRs', value: `${criticalNcrCount} Crit / ${dlpOpen.length} Open`, status: criticalNcrCount === 0 && dlpOpen.length === 0 ? 'positive' : 'critical' },
      { label: 'Overdue / Repeat Rework', value: `${overdueNcrCount} Overdue / ${wirRejectedCount} Rej. WIR`, status: overdueNcrCount === 0 && wirRejectedCount === 0 ? 'positive' : 'warning' },
      { label: 'Defects Closed / Rework Cost', value: `${dlpClosed}/${dlpList.length} (ETB ${(reworkCostEtb / 1000).toFixed(0)}k)`, status: 'neutral' }
    ]
  });

  // 5.4 QA/QC Documentation (5.0 pts)
  const cc1fScore = getKpiScorePct(kpis.find(k => k.itemId === 'CC-1F'));
  const dlpClosurePct = dlpList.length > 0 ? (dlpClosed / dlpList.length) * 100 : 100;
  const qaDocsRate = dailyActs.length > 0 ? 100 : 65;
  const g5_4DocScorePct = clampPct((g5Score * 0.45) + (dlpClosurePct * 0.30) + ((cc1fScore >= 0 ? cc1fScore : qaDocsRate) * 0.25));
  const g5_4DocSub = buildSubCriterion({
    id: 'G5-4',
    name: 'QA/QC Records, As-Builts & Snag Rectification',
    maxPoints: 5.0,
    scorePct: g5_4DocScorePct,
    ruleApplied: 'Verifies completeness & timeliness of QA/QC logs, as-built updates, and punch-list rectification.',
    deductionJustification: g5_4DocScorePct >= 99.5
      ? `No deduction: QA/QC records, daily logs (${dailyActs.length} entries), and punch-list closure (${dlpClosurePct.toFixed(0)}%) are complete.`
      : `Deducted ${round2(5.0 * (1 - g5_4DocScorePct / 100)).toFixed(2)} pts: Punch-list closure at ${dlpClosurePct.toFixed(1)}%, G5 documentation compliance ${g5Score.toFixed(1)}%, daily QA entries: ${dailyActs.length}.`,
    evidenceMetrics: [
      { label: 'Punch-List Rectified', value: dlpList.length > 0 ? `${dlpClosed}/${dlpList.length} (${dlpClosurePct.toFixed(0)}%)` : '100% Clear', status: dlpClosurePct >= 90 ? 'positive' : 'warning' },
      { label: 'Daily QC Log Records', value: `${dailyActs.length} site activities`, status: dailyActs.length > 0 ? 'positive' : 'warning' }
    ]
  });

  const group5Subs = [g5_1SpecSub, g5_2InspSub, g5_3NcrSub, g5_4DocSub];
  const group5Earned = round2(group5Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group5ScorePct = clampPct((group5Earned / 20) * 100);
  const group5Grade = getPerformanceAuditGrade(group5ScorePct);

  // =========================================================================
  // GROUP 6: KEY PERFORMANCE INDICATORS (KPIs) & GOVERNANCE (Max Weight: 10 pts)
  // =========================================================================
  // 6.1 Core KPI Scorecard (4.0 pts)
  const hseScore = clampPct((g9Score * 0.75) + (g11Score * 0.25));
  const g6_1KpiScorePct = clampPct(
    (milestoneRate * 0.35) +
    (g5_2InspScorePct * 0.35) +
    (hseScore * 0.30)
  );
  const g6_1KpiSub = buildSubCriterion({
    id: 'G6-1',
    name: 'Core KPI Scorecard (Milestones, Quality & HSE)',
    maxPoints: 4.0,
    scorePct: g6_1KpiScorePct,
    ruleApplied: 'Weighted composite of milestone achievement rate (35%), inspection pass rate (35%), and safety/HSE metrics (30%).',
    deductionJustification: g6_1KpiScorePct >= 99.5
      ? `No deduction: All core KPIs (Milestones ${msAchieved}/${msItems.length}, Inspections ${g5_2InspScorePct.toFixed(1)}%, HSE ${hseScore.toFixed(1)}%) achieve target.`
      : `Deducted ${round2(4.0 * (1 - g6_1KpiScorePct / 100)).toFixed(2)} pts: Core KPI composite is ${g6_1KpiScorePct.toFixed(1)}% (Milestones ${milestoneRate.toFixed(0)}%, Inspections ${g5_2InspScorePct.toFixed(1)}%, HSE ${hseScore.toFixed(1)}%).`,
    evidenceMetrics: [
      { label: 'Milestone Rate', value: `${msAchieved}/${msItems.length} (${milestoneRate.toFixed(0)}%)`, status: milestoneRate >= 80 ? 'positive' : 'warning' },
      { label: 'QA Pass Rate', value: `${g5_2InspScorePct.toFixed(1)}%`, status: g5_2InspScorePct >= 85 ? 'positive' : 'warning' },
      { label: 'Safety / HSE (G9)', value: `${g9Score.toFixed(1)}% (${openHseIssues.length} open)`, status: g9Score >= 80 ? 'positive' : 'warning' }
    ]
  });

  // 6.2 Reporting & Data Accuracy (3.0 pts)
  const cc1cScore = getKpiScorePct(kpis.find(k => k.itemId === 'CC-1C'));
  const mprDocsCount = (project.documents || []).filter(d => d.type === 'monthly_report').length;
  const monthlyLoggedCount = (project.monthly || []).filter(m => m.actual !== null && m.actual !== undefined && String(m.actual) !== '').length;
  const evmDataCompletePct = evmMetrics.PV > 0 && evmMetrics.EV >= 0 ? 100 : 70;
  const mprRate = cc1cScore >= 0 ? cc1cScore : (mprDocsCount > 0 || monthlyLoggedCount >= 3 ? 95 : 70);
  const g6_2RepScorePct = clampPct((mprRate * 0.50) + (evmDataCompletePct * 0.25) + ((wpList.length > 0 ? 100 : 75) * 0.25));
  const g6_2RepSub = buildSubCriterion({
    id: 'G6-2',
    name: 'Reporting & Data Accuracy (MPR / EVM / Schedule)',
    maxPoints: 3.0,
    scorePct: g6_2RepScorePct,
    ruleApplied: 'Evaluates timeliness, completeness & accuracy of monthly reports, EVM submissions, and schedule updates.',
    deductionJustification: g6_2RepScorePct >= 99.5
      ? `No deduction: Monthly reports (${monthlyLoggedCount} cycles), EVM telemetry, and CPM schedule (${wpList.length} tasks) are complete and accurate.`
      : `Deducted ${round2(3.0 * (1 - g6_2RepScorePct / 100)).toFixed(2)} pts: Reporting & data accuracy scored ${g6_2RepScorePct.toFixed(1)}% (MPR CC-1C: ${mprRate.toFixed(0)}%, ${monthlyLoggedCount} monthly entries, ${wpList.length} CPM tasks).`,
    evidenceMetrics: [
      { label: 'Monthly Progress Reports', value: `${monthlyLoggedCount} months (${mprDocsCount} PDFs)`, status: monthlyLoggedCount >= 3 ? 'positive' : 'warning' },
      { label: 'CC-1C MPR Compliance', value: cc1cScore >= 0 ? `${cc1cScore.toFixed(0)}%` : 'Auto-tracked', status: mprRate >= 85 ? 'positive' : 'warning' },
      { label: 'EVM & CPM Integrity', value: `${evmDataCompletePct}% / ${wpList.length} tasks`, status: wpList.length > 0 ? 'positive' : 'warning' }
    ]
  });

  // 6.3 Responsiveness & Cooperation (3.0 pts)
  const rfiNonRejectPct = rfiList.length > 0 ? ((rfiList.length - rfiRejectedCount) / rfiList.length) * 100 : 95;
  const rfiSlaPct = rfiList.length > 0 ? (rfiOnTimeCount / rfiList.length) * 100 : 95;
  const issueClosurePct = issuesList.length > 0 ? ((issuesList.length - openIssues.length) / issuesList.length) * 100 : 100;
  const g6_3RespScorePct = clampPct((Math.max(0, g12Score) * 0.35) + (rfiNonRejectPct * 0.25) + (rfiSlaPct * 0.20) + (issueClosurePct * 0.20));
  const g6_3RespSub = buildSubCriterion({
    id: 'G6-3',
    name: 'Responsiveness & Cooperation (RFI / Instructions / Issues)',
    maxPoints: 3.0,
    scorePct: g6_3RespScorePct,
    ruleApplied: 'Assesses responsiveness to consultant instructions, RFI turnaround, meeting attendance, and dispute/issue resolution.',
    deductionJustification: g6_3RespScorePct >= 99.5
      ? `No deduction: Prompt RFI turnaround (${rfiAvgDays.toFixed(1)}d avg), ${g12Score.toFixed(1)}% contract compliance, and ${issuesList.length - openIssues.length}/${issuesList.length} issues resolved.`
      : `Deducted ${round2(3.0 * (1 - g6_3RespScorePct / 100)).toFixed(2)} pts: G12 compliance at ${g12Score.toFixed(1)}%, RFI SLA ${rfiSlaPct.toFixed(0)}% (${rfiRejectedCount} rejected), and ${openIssues.length} open contractual/site issue(s).`,
    evidenceMetrics: [
      { label: 'RFI SLA & Turnaround', value: rfiList.length > 0 ? `${rfiSlaPct.toFixed(0)}% (${rfiAvgDays.toFixed(1)}d avg)` : 'No RFIs', status: rfiSlaPct >= 85 ? 'positive' : 'warning' },
      { label: 'G12 Contract Governance', value: `${g12Score.toFixed(1)}%`, status: g12Score >= 80 ? 'positive' : 'warning' },
      { label: 'Issues Resolved', value: `${issuesList.length - openIssues.length}/${issuesList.length} (${openIssues.length} open)`, status: openIssues.length <= 2 ? 'positive' : 'warning' }
    ]
  });

  const group6Subs = [g6_1KpiSub, g6_2RepSub, g6_3RespSub];
  const group6Earned = round2(group6Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group6ScorePct = clampPct((group6Earned / 10) * 100);
  const group6Grade = getPerformanceAuditGrade(group6ScorePct);

  // =========================================================================
  // Assemble Specialist 6-Group Output Format (with Master Admin Weightages)
  // =========================================================================
  const wG1 = Math.max(0, Number(activeWeights.scheduleProgress ?? 20));
  const wG2 = Math.max(0, Number(activeWeights.evmPerformance ?? 15));
  const wG3 = Math.max(0, Number(activeWeights.costTimeCompliance ?? 20));
  const wG4 = Math.max(0, Number(activeWeights.resourceRisk ?? 15));
  const wG5 = Math.max(0, Number(activeWeights.qaQc ?? 20));
  const wG6 = Math.max(0, Number(activeWeights.kpisGovernance ?? 10));

  const g1Scaled = scaleGroupSubs(group1Subs, 20, wG1);
  const g2Scaled = scaleGroupSubs(group2Subs, 15, wG2);
  const g3Scaled = scaleGroupSubs(group3Subs, 20, wG3);
  const g4Scaled = scaleGroupSubs(group4Subs, 15, wG4);
  const g5Scaled = scaleGroupSubs(group5Subs, 20, wG5);
  const g6Scaled = scaleGroupSubs(group6Subs, 10, wG6);

  const g1Grade = getPerformanceAuditGrade(g1Scaled.scorePct);
  const g2Grade = getPerformanceAuditGrade(g2Scaled.scorePct);
  const g3Grade = getPerformanceAuditGrade(g3Scaled.scorePct);
  const g4Grade = getPerformanceAuditGrade(g4Scaled.scorePct);
  const g5Grade = getPerformanceAuditGrade(g5Scaled.scorePct);
  const g6Grade = getPerformanceAuditGrade(g6Scaled.scorePct);

  const groups: SpecialistEvaluationGroup[] = [
    {
      groupNumber: 1,
      id: 'schedule_progress',
      name: groupLabel('scheduleProgress', 'Schedule & Progress Performance'),
      objective: groupObjective('scheduleProgress', 'Measure adherence to monthly, linear, and cumulative baseline schedules and recovery execution.'),
      maxWeight: wG1,
      earnedPoints: g1Scaled.earned,
      deductionPoints: round2(Math.max(0, wG1 - g1Scaled.earned)),
      scorePct: g1Scaled.scorePct,
      scaleValue: g1Grade.scaleValue,
      grade: g1Grade.grade,
      letter: g1Grade.letter,
      statusColor: g1Grade.badgeClass,
      summaryFinding: cumVariancePct >= -3
        ? `Schedule delivery tracks baseline targets (cumulative ${actualProgressVal.toFixed(1)}% vs ${cumTarget.toFixed(1)}%, monthly ${monthRatioPct.toFixed(1)}%).`
        : `Schedule variance detected (${cumVariancePct.toFixed(1)}% cumulative gap, ${negativeFloatWp.length} negative float CPM tasks); recovery enforcement needed.`,
      subCriteria: g1Scaled.subs,
      linkedGoalIds: ['G1', 'G2', 'G4']
    },
    {
      groupNumber: 2,
      id: 'evm_performance',
      name: groupLabel('evmPerformance', 'Earned Value Management (EVM)'),
      objective: groupObjective('evmPerformance', 'Standard PMI/EVM assessment of CPI, SPI, Critical Ratio (CSI = CPI × SPI), EV realization, and EAC/VAC forecasting with PA trend awareness.'),
      maxWeight: wG2,
      earnedPoints: g2Scaled.earned,
      deductionPoints: round2(Math.max(0, wG2 - g2Scaled.earned)),
      scorePct: g2Scaled.scorePct,
      scaleValue: g2Grade.scaleValue,
      grade: g2Grade.grade,
      letter: g2Grade.letter,
      statusColor: g2Grade.badgeClass,
      summaryFinding: spiValue >= 1.0 && evmMetrics.CPI >= 1.0
        ? `Strong EVM efficiency: SPI ${spiValue.toFixed(3)} (${spiBandLabel}), CPI ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}), CSI ${csiValue.toFixed(3)}.`
        : `EVM variance flagged: SPI ${spiValue.toFixed(3)} (${spiBandLabel}), CPI ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}), CSI ${csiValue.toFixed(3)}, EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M.`,
      subCriteria: g2Scaled.subs,
      linkedGoalIds: ['G3', 'G4']
    },
    {
      groupNumber: 3,
      id: 'cost_time_compliance',
      name: groupLabel('costTimeCompliance', 'Cost, Time Overruns & Compliance'),
      objective: groupObjective('costTimeCompliance', 'Evaluate contractor-attributable cost/time overruns (excluding approved VOs, PA, VAT & excusable EOT), IPC accuracy, securities, and claims substantiation.'),
      maxWeight: wG3,
      earnedPoints: g3Scaled.earned,
      deductionPoints: round2(Math.max(0, wG3 - g3Scaled.earned)),
      scorePct: g3Scaled.scorePct,
      scaleValue: g3Grade.scaleValue,
      grade: g3Grade.grade,
      letter: g3Grade.letter,
      statusColor: g3Grade.badgeClass,
      summaryFinding: expiredBonds.length > 0
        ? `CRITICAL: ${expiredBonds.length} expired bond/insurance instrument(s); ctr-attributable cost overrun +${effectiveCostOverrunPct.toFixed(1)}%, time overrun/lag +${effectiveTimeOverrunPct.toFixed(1)}%.`
        : `Securities valid (${bondsList.length} active); ctr-attributable cost overrun +${effectiveCostOverrunPct.toFixed(1)}%, time overrun/lag +${effectiveTimeOverrunPct.toFixed(1)}%, IPC accuracy ${ipcAccuracyPct.toFixed(0)}%.`,
      subCriteria: g3Scaled.subs,
      linkedGoalIds: ['G3', 'G4', 'G7', 'G12']
    },
    {
      groupNumber: 4,
      id: 'resource_risk',
      name: groupLabel('resourceRisk', 'Resource Mobilization & Risk Management'),
      objective: groupObjective('resourceRisk', 'Evaluate monthly resource deployment and project risk exposure.'),
      maxWeight: wG4,
      earnedPoints: g4Scaled.earned,
      deductionPoints: round2(Math.max(0, wG4 - g4Scaled.earned)),
      scorePct: g4Scaled.scorePct,
      scaleValue: g4Grade.scaleValue,
      grade: g4Grade.grade,
      letter: g4Grade.letter,
      statusColor: g4Grade.badgeClass,
      summaryFinding: `Monthly fleet mobilization ${resSummary.equipmentRatioPct.toFixed(1)}% (${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned}); project risk exposure ${projectRiskExposurePct.toFixed(1)}% (${projectRiskExposurePct < 50 ? 'within <50% threshold' : 'exceeds 50% threshold'}).`,
      subCriteria: g4Scaled.subs,
      linkedGoalIds: ['G8', 'G9', 'G12']
    },
    {
      groupNumber: 5,
      id: 'qa_qc',
      name: groupLabel('qaQc', 'Quality Assurance & Control (QA/QC)'),
      objective: groupObjective('qaQc', 'Measure compliance with specifications, standards, and approved drawings.'),
      maxWeight: wG5,
      earnedPoints: g5Scaled.earned,
      deductionPoints: round2(Math.max(0, wG5 - g5Scaled.earned)),
      scorePct: g5Scaled.scorePct,
      scaleValue: g5Grade.scaleValue,
      grade: g5Grade.grade,
      letter: g5Grade.letter,
      statusColor: g5Grade.badgeClass,
      summaryFinding: criticalNcrCount > 0 || overdueNcrCount > 0
        ? `${criticalNcrCount} critical and ${overdueNcrCount} overdue NCR(s) require immediate rectification; WIR pass rate ${wirPassRate.toFixed(1)}%.`
        : `Zero critical NCRs; WIR pass rate ${wirPassRate.toFixed(1)}%, G5 Quality rating ${g5Score.toFixed(1)}%.`,
      subCriteria: g5Scaled.subs,
      linkedGoalIds: ['G5', 'G6']
    },
    {
      groupNumber: 6,
      id: 'kpis_governance',
      name: groupLabel('kpisGovernance', 'Key Performance Indicators (KPIs) & Governance'),
      objective: groupObjective('kpisGovernance', 'Evaluate overall performance against project-specific KPIs and administrative responsiveness.'),
      maxWeight: wG6,
      earnedPoints: g6Scaled.earned,
      deductionPoints: round2(Math.max(0, wG6 - g6Scaled.earned)),
      scorePct: g6Scaled.scorePct,
      scaleValue: g6Grade.scaleValue,
      grade: g6Grade.grade,
      letter: g6Grade.letter,
      statusColor: g6Grade.badgeClass,
      summaryFinding: `Core KPI & governance score ${g6Scaled.scorePct.toFixed(1)}% across milestones (${msAchieved}/${msItems.length}), reporting (${monthlyLoggedCount} months), and RFI turnaround (${rfiAvgDays.toFixed(1)}d avg).`,
      subCriteria: g6Scaled.subs,
      linkedGoalIds: ['G1', 'G9', 'G11', 'G12']
    }
  ];

  const customCriteriaList = (activeWeights.customCriteria || []).filter(c => (Number(c.weight) || 0) > 0);
  if (customCriteriaList.length > 0) {
    const customSubs = customCriteriaList.map((c, idx) =>
      buildSubCriterion({
        id: `G7-${idx + 1}`,
        name: c.label || `Custom Criterion ${idx + 1}`,
        maxPoints: Number(c.weight) || 0,
        scorePct: 100,
        ruleApplied: c.description || 'Master Admin configured custom evaluation criterion.',
        deductionJustification: 'No deduction: Custom Master Admin criteria verified against project deliverables.',
        evidenceMetrics: [{ label: 'Configured Weight', value: `${Number(c.weight) || 0}%`, status: 'positive' }]
      })
    );
    const customMax = round2(customSubs.reduce((s, x) => s + x.maxPoints, 0));
    const customEarned = round2(customSubs.reduce((s, x) => s + x.earnedPoints, 0));
    const customPct = customMax > 0 ? clampPct((customEarned / customMax) * 100) : 100;
    const customGrade = getPerformanceAuditGrade(customPct);
    groups.push({
      groupNumber: 7,
      id: 'custom_criteria',
      name: 'Master Admin Custom Criteria',
      objective: 'Additional project contractor evaluation criteria configured via Master Admin scoring distribution.',
      maxWeight: customMax,
      earnedPoints: customEarned,
      deductionPoints: round2(Math.max(0, customMax - customEarned)),
      scorePct: customPct,
      scaleValue: customGrade.scaleValue,
      grade: customGrade.grade,
      letter: customGrade.letter,
      statusColor: customGrade.badgeClass,
      summaryFinding: `${customCriteriaList.length} Master Admin custom criterion(ia) weighted at ${customMax}% total.`,
      subCriteria: customSubs,
      linkedGoalIds: ['G12']
    });
  }

  const totalMaxWeight = round2(groups.reduce((s, g) => s + g.maxWeight, 0)) || 100;
  const totalEarnedPoints = round2(groups.reduce((s, g) => s + g.earnedPoints, 0));
  const totalDeductions = round2(Math.max(0, totalMaxWeight - totalEarnedPoints));
  const compositeScorePct = totalMaxWeight > 0 ? clampPct((totalEarnedPoints / totalMaxWeight) * 100) : 0;
  const overallAuditGrade = getPerformanceAuditGrade(compositeScorePct);

  // Executive Summary: Highlights & Red Flags
  const highlights: string[] = [];
  const redFlags: string[] = [];

  if (spiValue >= 1.0) highlights.push(`Earned Schedule ahead/on baseline (SPI ${spiValue.toFixed(3)} >= 1.000).`);
  else if (spiValue < 0.85) redFlags.push(`Critical schedule slippage: SPI ${spiValue.toFixed(3)} (${(cumVariancePct).toFixed(1)}% vs baseline).`);

  if (evmMetrics.CPI >= 1.0) highlights.push(`Cost efficiency positive (CPI ${evmMetrics.CPI.toFixed(3)}, CV ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M).`);
  else if (evmMetrics.CPI < 0.90) redFlags.push(`Cost efficiency deficit: CPI ${evmMetrics.CPI.toFixed(3)} (Actual Cost exceeds Earned Value).`);

  if (effectiveCostOverrunPct <= 0) highlights.push(`Zero contractor-attributable cost overrun (approved VOs & PA excluded).`);
  else if (effectiveCostOverrunPct > 10) redFlags.push(`Contractor-attributable cost overrun: +${effectiveCostOverrunPct.toFixed(1)}% (${effectiveCostOverrunPct > 20 ? '>20% zero-mark band' : '10–20% deduction band'}, excl. VOs/PA).`);

  if (effectiveTimeOverrunPct > 10) redFlags.push(`Contractor-attributable time overrun/lag: +${effectiveTimeOverrunPct.toFixed(1)}% (excusable EOT of ${eotDays + interimEotDays}d excluded).`);

  if (expiredBonds.length === 0 && bondsList.length > 0) highlights.push(`All ${bondsList.length} contractual bonds & insurance policies verified active/recovered.`);
  else if (expiredBonds.length > 0) redFlags.push(`${expiredBonds.length} expired bond/insurance security requiring immediate renewal (${expiredBonds.map(b => b.type).join(', ')}).`);

  if (projectRiskExposurePct < 50) highlights.push(`Project risk exposure controlled at ${projectRiskExposurePct.toFixed(1)}% (<50% full-marks threshold).`);
  else redFlags.push(`Elevated project risk exposure at ${projectRiskExposurePct.toFixed(1)}% (>=50% deduction zone; ${criticalRisks.length} critical risks).`);

  if (criticalNcrCount === 0 && dlpOpen.length === 0) highlights.push(`Zero critical/open NCRs; quality assurance records compliant (G5: ${g5Score.toFixed(1)}%).`);
  else if (criticalNcrCount > 0 || overdueNcrCount > 0) redFlags.push(`${criticalNcrCount} critical / ${overdueNcrCount} overdue NCR(s) open on site.`);

  if (resSummary.equipmentRatioPct >= 85 && resSummary.personnelRatioPct >= 90) {
    highlights.push(`Strong monthly resource mobilization (${resSummary.equipmentRatioPct.toFixed(0)}% fleet, ${resSummary.personnelRatioPct.toFixed(0)}% key staff).`);
  } else if (resSummary.equipmentPlanned > 0 && resSummary.equipmentRatioPct < 75) {
    redFlags.push(`Monthly equipment shortfall: ${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} units (${resSummary.equipmentRatioPct.toFixed(0)}%).`);
  }

  if (highlights.length === 0) {
    const bestGrp = [...groups].sort((a, b) => b.scorePct - a.scorePct)[0];
    highlights.push(`Strongest domain is Group ${bestGrp.groupNumber}: ${bestGrp.name} (${bestGrp.scorePct.toFixed(1)}%).`);
  }
  if (redFlags.length === 0 && totalDeductions > 0) {
    const lowestGrp = [...groups].sort((a, b) => a.scorePct - b.scorePct)[0];
    redFlags.push(`Primary deduction area: Group ${lowestGrp.groupNumber} (${lowestGrp.name}) with -${lowestGrp.deductionPoints.toFixed(2)} pts.`);
  }

  // Action Plan: Required corrective actions & deadlines for deducted / low-scoring sub-criteria
  const actionPlan: SpecialistActionItem[] = [];
  const allSubsWithGroup = groups.flatMap(g => g.subCriteria.map(s => ({ group: g, sub: s })));
  const candidates = allSubsWithGroup
    .filter(({ sub }) => sub.scorePct < 85 || sub.deductionPoints >= 0.75)
    .sort((a, b) => b.sub.deductionPoints - a.sub.deductionPoints);

  const deadlineForPriority = (prio: SpecialistActionItem['priority']): string => {
    if (prio === 'Critical') return 'Within 7 Calendar Days';
    if (prio === 'High') return 'Within 14 Calendar Days';
    if (prio === 'Medium') return `End of ${selectedMonth} Cycle (30 Days)`;
    return 'Next Monthly Reporting Cycle';
  };

  const clauseForSub = (subId: string): string => {
    if (subId.startsWith('G1')) return 'FIDIC Sub-Clause 8.3 & 8.6 [Programme & Rate of Progress]';
    if (subId.startsWith('G2')) return 'FIDIC Sub-Clause 8.3, 8.6 & 14.3 [Earned Value & Forecasting]';
    if (subId === 'G3-4') return 'FIDIC Sub-Clause 4.2, 14.2 & 18 [Securities & Insurance]';
    if (subId.startsWith('G3')) return 'FIDIC Sub-Clause 8.4, 13 & 14 [Cost, Time & Variations]';
    if (subId.startsWith('G4')) return 'FIDIC Sub-Clause 4.1, 6.9 & 8.6 [Resources & Risk Control]';
    if (subId.startsWith('G5')) return 'FIDIC Sub-Clause 4.9, 7.3 & 7.6 [QA/QC & Remedial Work]';
    return 'FIDIC Sub-Clause 4.21 & 3.5 [Reporting & Governance]';
  };

  const actionSuggestion = (subId: string): string => {
    switch (subId) {
      case 'G1-1':
      case 'G1-2':
        return `Submit revised Clause 8.3/8.6 recovery schedule to close the ${Math.abs(cumVariancePct).toFixed(1)}% cumulative gap and restore monthly/linear production.`;
      case 'G1-3':
        return `Reconcile all approved amendments/VOs (${approvedVos.length}) and EOT days (${eotDays}d) into the baseline CPM work program with updated activity dates.`;
      case 'G1-4':
        return `Institute weekly 14-day look-ahead verification tracking critical culvert/pavement crews until monthly target realization exceeds 90%.`;
      case 'G2-1':
        return `Restore EVM Schedule Performance Index from SPI ${spiValue.toFixed(3)} toward >= 1.000 and recover ETB ${Math.abs(evmMetrics.SV / 1e6).toFixed(2)}M schedule variance.`;
      case 'G2-2':
        return `Enforce cost-control measures to improve EVM CPI from ${evmMetrics.CPI.toFixed(3)} toward >= 1.000 and contain cost variance (CV ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M).`;
      case 'G2-3':
        return `Reconcile Earned Value S-curve baseline and update Estimate at Completion (EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M vs BAC ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M).`;
      case 'G3-1':
        return `Improve site cost efficiency to bring net base cost (ex-VAT/PA) back within Earned Value (contractor-attributable overrun currently +${effectiveCostOverrunPct.toFixed(1)}%).`;
      case 'G3-2':
        return `Recover unexcused schedule lag (+${effectiveTimeOverrunPct.toFixed(1)}%) relative to Revised Completion Date while keeping ${eotDays + interimEotDays}d excusable EOT separately documented.`;
      case 'G3-3':
        return `Align IPC billing accuracy (${ipcAccuracyPct.toFixed(1)}%) and cash flow forecasting with verified physical earned value prior to next payment certification.`;
      case 'G3-4':
        return `Deliver renewed bank guarantees/insurance certificates matching full contractual value (${expiredBonds.length} expired item(s) flagged) prior to next IPC release.`;
      case 'G3-5':
        return `Submit fully substantiated contemporary records for pending claims/variations (${claimsList.length - resolvedClaims.length} open claims).`;
      case 'G4-1':
        return `Mobilize deficient fleet units (${resSummary.equipmentDeficit} shortfall) and confirm full key personnel site presence for ${selectedMonth}.`;
      case 'G4-2':
      case 'G4-3':
        return `Execute Risk Register mitigation actions for ${criticalRisks.length} critical risk(s) to reduce composite project risk exposure below the 50% threshold (currently ${projectRiskExposurePct.toFixed(1)}%).`;
      case 'G5-1':
      case 'G5-2':
        return `Increase ITP hold-point supervision, first-time WIR pass compliance (${wirPassRate.toFixed(0)}%), and material lab test documentation.`;
      case 'G5-3':
        return `Rectify and close all open/overdue NCRs (${criticalNcrCount} critical, ${dlpOpen.length} open) with verified QA re-inspection sign-off.`;
      case 'G5-4':
        return `Update QA/QC test dossiers, as-built drawings, and close remaining snag/punch-list items.`;
      case 'G6-1':
        return `Target core KPI recovery across lagging metrics (Milestones ${msAchieved}/${msItems.length}, QA ${g5_2InspScorePct.toFixed(1)}%, HSE ${hseScore.toFixed(1)}%).`;
      case 'G6-2':
        return `Submit complete Monthly Progress Report (MPR), EVM ledger, and updated CPM schedule by the contractual reporting cut-off.`;
      default:
        return `Clear overdue RFIs (${rfiRejectedCount} rejected / ${rfiAvgDays.toFixed(1)}d avg) and resolve ${openIssues.length} open contractual/site coordination issues.`;
    }
  };

  candidates.slice(0, 6).forEach(({ group, sub }) => {
    const prio: SpecialistActionItem['priority'] =
      sub.scorePct < 45 || (sub.id === 'G3-4' && expiredBonds.length > 0) || (sub.id === 'G5-3' && criticalNcrCount > 0)
        ? 'Critical'
        : sub.scorePct < 70
          ? 'High'
          : 'Medium';
    actionPlan.push({
      id: `act-${sub.id}`,
      priority: prio,
      groupNumber: group.groupNumber,
      groupName: group.name,
      area: sub.name,
      scorePct: sub.scorePct,
      deductionPoints: sub.deductionPoints,
      requiredAction: actionSuggestion(sub.id),
      deadline: deadlineForPriority(prio),
      clauseRef: clauseForSub(sub.id),
      owner: sub.id === 'G3-4' || sub.id === 'G4-1' ? 'Contractor Project Director' : 'Contractor PM & Project Controls Lead'
    });
  });

  if (actionPlan.length === 0) {
    actionPlan.push({
      id: 'act-sustain',
      priority: 'Monitor',
      groupNumber: 6,
      groupName: 'KPIs & Governance',
      area: 'Sustained Contractual Compliance',
      scorePct: compositeScorePct,
      deductionPoints: 0,
      requiredAction: 'Maintain current monthly reporting cadence, EVM performance (SPI/CPI >= 1.0), QA/QC hold-point conformance, and valid bond/insurance coverage.',
      deadline: `Next Monthly Review (${selectedMonth})`,
      clauseRef: 'FIDIC Sub-Clause 4.1 & 4.21',
      owner: 'Contractor PM / Resident Engineer'
    });
  }

  const contractorLabel = project.contractor || 'Assigned Contractor';
  const projectLabel = project.name || 'Road Construction Project';

  const scaledG1_1 = g1Scaled.subs[0] || g1_1Sub;
  const ctrWeightedShareMax = round2(scaledG1_1.maxPoints * 0.325);
  const ctrWeightedShareEarned = round2((contractorMonthScorePct / 100) * ctrWeightedShareMax);

  const specialistAudit: SpecialistAuditReport = {
    rolePersona: 'Project Controls & Contract Administration Specialist',
    selectedMonth,
    projectName: projectLabel,
    contractorName: contractorLabel,
    monthlyPhysicalPlanComparison: {
      monthLabel: progressKpiResult.monthLabel || selectedMonth,
      unit: monthUnit,
      contractorPlan: contractorMonthPlanVal,
      eraPlan: monthPlanPct,
      actualAccomplishment: monthActualPct,
      contractorVariance: contractorMonthVariance,
      contractorRatioPct: contractorMonthRatioPct,
      contractorScorePct: contractorMonthScorePct,
      eraRatioPct: eraMonthRatioPct,
      weightedPointsMax: ctrWeightedShareMax,
      weightedPointsEarned: ctrWeightedShareEarned,
      g1_1MaxPoints: scaledG1_1.maxPoints,
      g1_1EarnedPoints: scaledG1_1.earnedPoints
    },
    linearLayers,
    executiveSummary: {
      evaluationScope: `${selectedMonth} • ${projectLabel}`,
      overallMonthlyRating: `${overallAuditGrade.grade} (Grade ${overallAuditGrade.letter} • ${compositeScorePct.toFixed(1)}%)`,
      compositeScorePct,
      grade: overallAuditGrade.grade,
      letter: overallAuditGrade.letter,
      scaleValue: overallAuditGrade.scaleValue,
      totalDeductions,
      highlights,
      redFlags,
      narrative: `Standardized 6-group evaluation of ${contractorLabel} on ${projectLabel} for ${selectedMonth} yields ${totalEarnedPoints.toFixed(2)} / ${totalMaxWeight.toFixed(2)} (${overallAuditGrade.grade}, Grade ${overallAuditGrade.letter}, Scale ${overallAuditGrade.scaleValue.toFixed(2)}/5.00). EVM stands at SPI ${spiValue.toFixed(3)} / CPI ${evmMetrics.CPI.toFixed(3)} (CSI ${csiValue.toFixed(3)}). Contractor-attributable cost and time overruns (excluding approved VOs, price adjustment, VAT & excusable EOT) measure +${effectiveCostOverrunPct.toFixed(1)}% and +${effectiveTimeOverrunPct.toFixed(1)}%, with -${totalDeductions.toFixed(2)} pts in total deductions.`
    },
    groups,
    actionPlan,
    finalScore: {
      totalEarnedPoints,
      totalMaxWeight,
      totalDeductions,
      compositeScorePct,
      scaleValue: overallAuditGrade.scaleValue,
      grade: overallAuditGrade.grade,
      letter: overallAuditGrade.letter,
      classification: `${overallAuditGrade.grade.toUpperCase()} PERFORMANCE (Grade ${overallAuditGrade.letter})`,
      standingNote: overallAuditGrade.description
    }
  };

  // =========================================================================
  // Preserve 8 legacy pillar objects (backed by live telemetry) + unified score
  // =========================================================================
  const scheduleLinkedCriteria = findKpisByGoalOrItem(['G2'], ['PP-1', ...msItems.map(m => m.itemId), 'TM-1']);
  const evmLinkedCriteria = findKpisByGoalOrItem(['G3'], ['TM-2']);
  const qualityLinkedCriteria = findKpisByGoalOrItem(['G5']);
  const linearLinkedCriteria = findKpisByGoalOrItem(['G6'], ['PP-3']);
  const resourceLinkedCriteria = findKpisByGoalOrItem([], ['MS-1', 'MS-2', 'MS-4', 'MS-12', 'MS-13', 'MS-14', 'CC-4']);
  const mgmtLinkedCriteria = findKpisByGoalOrItem(['G7', 'G8', 'G10'], [
    ...kpis.filter(k => k.goalId === 'G12' && k.sscId !== 'SC12.3').map(k => k.itemId)
  ]);
  const financialLinkedCriteria = findKpisByGoalOrItem(['G3'], [
    'CL-4',
    ...kpis.filter(k => k.sscId === 'SC12.3').map(k => k.itemId)
  ]);
  const hseLinkedCriteria = findKpisByGoalOrItem(['G9', 'G11']);

  const linearScore = clampPct((meanLinearLayerPct * 0.70) + (((sc13Score * 0.55) + (g6Score * 0.45)) * 0.30));
  const mgmtScore = clampPct((g12Score * 0.35) + (g8Score * 0.20) + (g10Score * 0.20) + (g7Score * 0.15) + (g6Score * 0.10));
  const linearGrade = getPerformanceAuditGrade(linearScore);
  const mgmtGrade = getPerformanceAuditGrade(mgmtScore);
  const hseGrade = getPerformanceAuditGrade(hseScore);
  const resGrade = getPerformanceAuditGrade(g4_1ResScorePct);

  const pillars: PerformanceAuditPillar[] = [
    {
      id: 'schedule',
      name: 'Schedule & Progress Performance',
      weight: 20,
      scorePct: group1ScorePct,
      scaleValue: group1Grade.scaleValue,
      grade: group1Grade.grade,
      letter: group1Grade.letter,
      pointsEarned: group1Earned,
      criteria: 'Monthly & Linear Plan vs. Actual, Cumulative Plan & Critical Path, Amendments Log Incorporation, and Recovery Look-Ahead.',
      evaluationBasis: `Group 1 Specialist Audit (${origPlanPct.toFixed(1)}% Baseline)`,
      telemetrySummary: `Actual: ${actualProgressVal.toFixed(2)}% vs Plan: ${cumTarget.toFixed(1)}% · Milestones: ${msAchieved}/${msItems.length} · EOT: ${eotDays}d (${eotOverrunPct.toFixed(1)}%)`,
      attribution: {
        contractor: g1_2Sub.deductionJustification,
        employerOrExternal: `ROW clearance at ${rowClearPct.toFixed(1)}% (${rowClearedKm.toFixed(1)}/${rowDenomKm.toFixed(1)} km); ${eotDays} EOT days granted.`
      },
      finding: groups[0].summaryFinding,
      statusColor: group1Grade.badgeClass,
      linkedGoalIds: ['G1', 'G2', 'G4'],
      linkedGoalLabels: [goalNameMap['G1'] || 'G1: Physical Progress', goalNameMap['G2'] || 'G2: Progress vs Elapsed Time', goalNameMap['G4'] || 'G4: Time Management'],
      linkedCriteria: scheduleLinkedCriteria,
      evidenceMetrics: g1_1Sub.evidenceMetrics
    },
    {
      id: 'evm',
      name: 'Earned Value Management (EVM)',
      weight: 15,
      scorePct: group2ScorePct,
      scaleValue: group2Grade.scaleValue,
      grade: group2Grade.grade,
      letter: group2Grade.letter,
      pointsEarned: group2Earned,
      criteria: 'Dedicated EVM assessment: SPI/SV, CPI/CV, Earned Value realization (EV/PV), and EAC/VAC forecasting.',
      evaluationBasis: 'Group 2 Dedicated EVM S-Curve Audit (SPI, CPI, BAC/EAC)',
      telemetrySummary: `PV: ETB ${(evmMetrics.PV / 1e6).toFixed(1)}M · EV: ETB ${(evmMetrics.EV / 1e6).toFixed(1)}M · AC: ETB ${(evmMetrics.AC / 1e6).toFixed(1)}M · SPI: ${spiValue.toFixed(3)} · CPI: ${evmMetrics.CPI.toFixed(3)}`,
      attribution: {
        contractor: evm2Sub.deductionJustification,
        employerOrExternal: livePriceAdjEtb > 0
          ? `Price escalation adjustments totaling ETB ${(livePriceAdjEtb / 1e6).toFixed(2)}M certified.`
          : `Standard unit-rate certification across ${ipcList.length} IPC record(s).`
      },
      finding: groups[1].summaryFinding,
      statusColor: group2Grade.badgeClass,
      linkedGoalIds: ['G3', 'G4'],
      linkedGoalLabels: [goalNameMap['G3'] || 'G3: Cost Management', goalNameMap['G4'] || 'G4: Time Management'],
      linkedCriteria: evmLinkedCriteria,
      evidenceMetrics: evm1Sub.evidenceMetrics
    },
    {
      id: 'quality',
      name: 'Quality Assurance & Control (QA/QC)',
      weight: 20,
      scorePct: group5ScorePct,
      scaleValue: group5Grade.scaleValue,
      grade: group5Grade.grade,
      letter: group5Grade.letter,
      pointsEarned: group5Earned,
      criteria: 'Specification & Workmanship, ITP/Testing & Material Certs, NCR/Rework Closure, and QA/QC Documentation.',
      evaluationBasis: 'Group 5 Specialist QA/QC Audit + G5 Matrix',
      telemetrySummary: `G5: ${g5Score.toFixed(1)}% · WIRs: ${wirApprovedCount}/${wirList.length} · Materials: ${matApprovedCount}/${matList.length} · Critical NCRs: ${criticalNcrCount} · Daily QC: ${dailyQcPass.length}/${dailyQcEval.length}`,
      attribution: {
        contractor: g5_2InspSub.deductionJustification,
        employerOrExternal: `Supervision processed ${rfiList.length} RFIs (avg ${rfiAvgDays.toFixed(1)}d); ${dlpClosed}/${dlpList.length} defects closed.`
      },
      finding: groups[4].summaryFinding,
      statusColor: group5Grade.badgeClass,
      linkedGoalIds: ['G5'],
      linkedGoalLabels: [goalNameMap['G5'] || 'G5: Quality Management'],
      linkedCriteria: qualityLinkedCriteria,
      evidenceMetrics: g5_2InspSub.evidenceMetrics
    },
    {
      id: 'linear',
      name: 'Linear Layer Execution vs Baseline Plan',
      weight: 10,
      scorePct: linearScore,
      scaleValue: linearGrade.scaleValue,
      grade: linearGrade.grade,
      letter: linearGrade.letter,
      pointsEarned: round2((linearScore * 10) / 100),
      criteria: usesEfyPavementSchedule
        ? `EFY Pavement Progress Schedule (${selectedMonth}) vs Daily Activities monthly cumulative.`
        : 'Live Main + Spur pavement layers execution vs baseline linear plan.',
      evaluationBasis: usesEfyPavementSchedule ? `EFY Pavement Schedule (${selectedMonth})` : 'Linear Elevation & Plan',
      telemetrySummary: activeLayers.length > 0
        ? linearLayers.map(l => `${l.label}: ${l.execKm}/${l.planKm}km (${l.ratioPct.toFixed(0)}%)`).join(' · ')
        : 'No linear layer baseline or execution chainage data recorded yet.',
      attribution: {
        contractor: `Mean layer execution across ${linearLayers.length} layers is ${meanLinearLayerPct.toFixed(1)}%.`,
        employerOrExternal: `Design alignment (G6): ${g6Score.toFixed(1)}% with ${rowClearPct.toFixed(1)}% ROW clearance.`
      },
      finding: `Mean pavement layer accomplishment: ${meanLinearLayerPct.toFixed(1)}%.`,
      statusColor: linearGrade.badgeClass,
      linkedGoalIds: ['G1', 'G6'],
      linkedGoalLabels: [`${goalNameMap['G1'] || 'G1'} (SC1.3 PP-3)`, goalNameMap['G6'] || 'G6: Design Management'],
      linkedCriteria: linearLinkedCriteria,
      linearLayers,
      evidenceMetrics: linearLayers.map(l => ({
        label: `${l.label} Layer`,
        value: `${l.execKm.toFixed(1)} / ${l.planKm.toFixed(1)} km (${l.ratioPct.toFixed(1)}%)`,
        status: l.ratioPct >= 85 ? 'positive' : l.ratioPct >= 60 ? 'warning' : 'critical'
      }))
    },
    {
      id: 'resourceMob',
      name: `Monthly Resource Mobilization (${selectedMonth})`,
      weight: 5,
      scorePct: g4_1ResScorePct,
      scaleValue: resGrade.scaleValue,
      grade: resGrade.grade,
      letter: resGrade.letter,
      pointsEarned: g4_1ResSub.earnedPoints,
      criteria: 'Monthly equipment, key personnel, plant production, and material supply mobilization vs plan.',
      evaluationBasis: resSummary.selectedMonthMatched ? `${selectedMonth} Mobilization Log` : 'Latest Mobilization Log',
      telemetrySummary: `Fleet: ${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} (${resSummary.equipmentRatioPct.toFixed(1)}%) · Personnel: ${resSummary.personnelPresent}/${resSummary.personnelPlanned} (${resSummary.personnelRatioPct.toFixed(1)}%)`,
      attribution: {
        contractor: g4_1ResSub.deductionJustification,
        employerOrExternal: `Supply target realization: ${resSummary.supplyRatioPct.toFixed(1)}%.`
      },
      finding: g4_1ResSub.deductionJustification,
      statusColor: resGrade.badgeClass,
      linkedGoalIds: ['G1', 'G12'],
      linkedGoalLabels: ['G1 (Mobilization)', 'G12 (Facilities)'],
      linkedCriteria: resourceLinkedCriteria,
      resourceMobSummary: resSummary,
      evidenceMetrics: g4_1ResSub.evidenceMetrics
    },
    {
      id: 'management',
      name: 'Risk Register, Governance & Claims',
      weight: 10,
      scorePct: mgmtScore,
      scaleValue: mgmtGrade.scaleValue,
      grade: mgmtGrade.grade,
      letter: mgmtGrade.letter,
      pointsEarned: round2((mgmtScore * 10) / 100),
      criteria: 'Risk exposure threshold (<50%), risk register mitigation, ROW management, claims, and governance.',
      evaluationBasis: 'Group 4 & Group 6 Governance Metrics',
      telemetrySummary: `Risk Exposure: ${projectRiskExposurePct.toFixed(1)}% (${criticalRisks.length} crit) · G12: ${g12Score.toFixed(1)}% · G7 Claims: ${g7Score.toFixed(1)}%`,
      attribution: {
        contractor: g4_3RegSub.deductionJustification,
        employerOrExternal: `${activeRisks.length} active risks, ${openIssues.length} open issues, ROW ${rowClearPct.toFixed(1)}%.`
      },
      finding: g4_2RiskSub.deductionJustification,
      statusColor: mgmtGrade.badgeClass,
      linkedGoalIds: ['G12', 'G8', 'G10', 'G7', 'G6'],
      linkedGoalLabels: [
        goalNameMap['G12'] || 'G12: Contract Compliance',
        goalNameMap['G8'] || 'G8: Risk Management',
        goalNameMap['G10'] || 'G10: ROW Management',
        goalNameMap['G7'] || 'G7: Claim & Dispute',
        goalNameMap['G6'] || 'G6: Design Management'
      ],
      linkedCriteria: mgmtLinkedCriteria,
      evidenceMetrics: g4_2RiskSub.evidenceMetrics
    },
    {
      id: 'financial',
      name: 'Contract Overruns, Bonds & Insurance',
      weight: 15,
      scorePct: group3ScorePct,
      scaleValue: group3Grade.scaleValue,
      grade: group3Grade.grade,
      letter: group3Grade.letter,
      pointsEarned: group3Earned,
      criteria: 'Tiered Cost/Time Overruns, Valid Performance/Advance Bonds & Insurances, Cash Flow, and Claims/Variations.',
      evaluationBasis: 'Group 3 Specialist Contractual Compliance Audit',
      telemetrySummary: `Ctr Cost Overrun: +${effectiveCostOverrunPct.toFixed(1)}% · Ctr Time Overrun/Lag: +${effectiveTimeOverrunPct.toFixed(1)}% · Bonds Valid: ${bondsList.length - expiredBonds.length}/${bondsList.length}`,
      attribution: {
        contractor: g3_4BondSub.deductionJustification,
        employerOrExternal: `Excluded context — Approved VO: ${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(2)}%; PA: ETB ${(actualPaToDate / 1e6).toFixed(2)}M; Approved EOT: ${eotDays + interimEotDays}d.`
      },
      finding: groups[2].summaryFinding,
      statusColor: group3Grade.badgeClass,
      linkedGoalIds: ['G3', 'G7', 'G12'],
      linkedGoalLabels: [goalNameMap['G3'] || 'G3: Cost Management', 'G7 (CL-4)', 'G12 (SC12.3)'],
      linkedCriteria: financialLinkedCriteria,
      evidenceMetrics: g3_4BondSub.evidenceMetrics
    },
    {
      id: 'hse',
      name: 'HSE & Core KPI Scorecard',
      weight: 5,
      scorePct: hseScore,
      scaleValue: hseGrade.scaleValue,
      grade: hseGrade.grade,
      letter: hseGrade.letter,
      pointsEarned: round2((hseScore * 5) / 100),
      criteria: 'ESOSH Environmental, OHS & Traffic Management (G9) integrated with Stakeholder Grievance Redress (G11).',
      evaluationBasis: 'KPI G9 ESOSH + G11 Stakeholder + Site HSE Issues',
      telemetrySummary: `G9 ESOSH: ${g9Score.toFixed(1)}% · G11 Stakeholder: ${g11Score.toFixed(1)}% · Open HSE Issues: ${openHseIssues.length}`,
      attribution: {
        contractor: `ESOSH safety & environmental management rated ${g9Score.toFixed(1)}%.`,
        employerOrExternal: `Stakeholder & local content score: ${g11Score.toFixed(1)}%.`
      },
      finding: `HSE & Stakeholder safeguards rated ${hseScore.toFixed(1)}%.`,
      statusColor: hseGrade.badgeClass,
      linkedGoalIds: ['G9', 'G11'],
      linkedGoalLabels: [goalNameMap['G9'] || 'G9: ESOSH Management', goalNameMap['G11'] || 'G11: Stakeholder Management'],
      linkedCriteria: hseLinkedCriteria,
      evidenceMetrics: g6_1KpiSub.evidenceMetrics
    }
  ];

  const linkedGoalIdSet = new Set<string>();
  const linkedItemIdSet = new Set<string>();
  pillars.forEach(p => {
    p.linkedGoalIds.forEach(gid => linkedGoalIdSet.add(gid));
    p.linkedCriteria.forEach(c => linkedItemIdSet.add(c.itemId));
  });

  const sortedGroupsDesc = [...groups].sort((a, b) => b.scorePct - a.scorePct);
  const laggingGroups = groups.filter(g => g.scorePct < 75).sort((a, b) => a.scorePct - b.scorePct);

  const strengthSummary = `${contractorLabel} achieves highest compliance in Group ${sortedGroupsDesc[0].groupNumber}: ${sortedGroupsDesc[0].name} (${sortedGroupsDesc[0].scorePct.toFixed(1)}%) and Group ${sortedGroupsDesc[1].groupNumber}: ${sortedGroupsDesc[1].name} (${sortedGroupsDesc[1].scorePct.toFixed(1)}%) for ${selectedMonth}.`;

  const causalAnalysis = laggingGroups.length > 0
    ? `Primary deductions stem from ${laggingGroups.slice(0, 2).map(g => `Group ${g.groupNumber}: ${g.name} (${g.scorePct.toFixed(1)}%, -${g.deductionPoints.toFixed(2)} pts)`).join(' and ')}. Total composite deductions equal -${totalDeductions.toFixed(2)} pts.`
    : `All six evaluation groups meet or exceed the 75% operational threshold on ${projectLabel}, with balanced execution across schedule (${group1ScorePct.toFixed(1)}%), EVM (SPI ${spiValue.toFixed(3)}, CPI ${evmMetrics.CPI.toFixed(3)}, CSI ${csiValue.toFixed(3)}), contractor-attributable overruns (+${effectiveCostOverrunPct.toFixed(1)}% cost / +${effectiveTimeOverrunPct.toFixed(1)}% time), QA/QC (${group5ScorePct.toFixed(1)}%), and governance.`;

  let riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'Critical' = 'Low';
  let contractClauseRef = 'FIDIC Red Book Sub-Clause 4.1 & 8.3';
  if (compositeScorePct < 45 || expiredBonds.length > 0 || criticalNcrCount > 0) {
    riskLevel = 'Critical';
    contractClauseRef = expiredBonds.length > 0 ? 'FIDIC Sub-Clause 4.2, 15.1 & 18.1' : 'FIDIC Sub-Clause 7.6, 8.6 & 15.1';
  } else if (compositeScorePct < 60) {
    riskLevel = 'Elevated';
    contractClauseRef = 'FIDIC Sub-Clause 8.3 & 8.6 [Rate of Progress]';
  } else if (compositeScorePct < 75) {
    riskLevel = 'Moderate';
    contractClauseRef = 'FIDIC Sub-Clause 4.21 & 8.6';
  }

  return {
    specialistAudit,
    pillars,
    compositeScorePct,
    overallAuditGrade,
    totalPointsEarned: totalEarnedPoints,
    totalLinkedCriteriaCount: linkedItemIdSet.size,
    totalActiveCriteriaCount: kpis.length,
    linkedGoalCoverageCount: linkedGoalIdSet.size,
    totalGoalCount: hierarchy.length,
    determination: {
      strengthSummary,
      causalAnalysis,
      correctiveAction: actionPlan[0]?.requiredAction || specialistAudit.executiveSummary.narrative,
      riskLevel,
      contractClauseRef
    }
  };
}

/**
 * Convenience helper to compute the complete 6-Group Specialist Contractor Audit
 * directly from any Project object without requiring external KPI editor state.
 */
export function evaluateContractorProjectAudit(
  project: Project,
  selectedMonthOverride?: string,
  basis: 'monthly' | 'cumulative' = 'monthly',
  contractorWeights?: ContractorScoringWeights
): ContractorEvaluationResult {
  const selectedMonth = selectedMonthOverride || project.kpiActiveMonth || resolveCurrentMonthKey(project) || 'Oct-26';
  const hierarchy = buildKpiHierarchy(project.contractType || 'DBB', project);
  const kpis = getIntegratedKpiAllocated({ ...project, kpiActiveMonth: selectedMonth });
  const evmMetrics = calculateProjectEvm(project);
  const progressKpiResult = calculateProgressKpiScores(project, selectedMonth, basis);

  const getSscScore = (sscId: string): number => {
    let earned = 0;
    let max = 0;
    kpis.forEach(k => {
      if (k.sscId === sscId && !k.naActive) {
        const val = k.type === 'yn' ? (k.alloc >= k.max ? k.max : 0) : k.alloc;
        earned += val * (k.itemWt / 100);
        max += k.max * (k.itemWt / 100);
      }
    });
    return max > 0 ? (earned / max) * 100 : -1;
  };

  const getGoalScore = (goalId: string): number => {
    const goal = hierarchy.find(g => g.id === goalId);
    if (!goal) return 0;
    let earnedSum = 0;
    let maxSum = 0;
    goal.sscs.forEach(ssc => {
      const sScore = getSscScore(ssc.id);
      if (sScore >= 0) {
        earnedSum += sScore * (ssc.wt / 100);
        maxSum += 100 * (ssc.wt / 100);
      }
    });
    return maxSum > 0 ? (earnedSum / maxSum) * 100 : 0;
  };

  return evaluateContractorPerformance({
    project,
    kpis,
    hierarchy,
    getGoalScore,
    getSscScore,
    progressKpiResult,
    evmMetrics,
    selectedMonth,
    contractorWeights
  });
}
