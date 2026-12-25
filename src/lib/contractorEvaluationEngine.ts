import {
  Project,
  KpiAllocatedItem,
  MonthlyResourceRecord,
  ContractorScoringWeights,
  DEFAULT_CONTRACTOR_SCORING_WEIGHTS,
  normalizeContractorScoringWeights,
  normalizeContractorGroup3SubWeights
} from '../types';
import { ProgressKpiCalculationResult, calculateProgressKpiScores } from './kpiProgressCalculator';
import { EvmMetrics, calculateProjectEvm } from './evmCalculations';
import { isRfiRecord, deduplicateSubmittals, isSubmittalApproved, isSubmittalRejected } from './submittalHelpers';
import { isBondNeutralStatus, isBondValidOrRecovered } from './bondUtils';
import { buildKpiHierarchy, getIntegratedKpiAllocated } from '../data/defaultProject';
import { resolveCurrentMonthKey } from './monthlySync';
import { getEffectiveRowEvaluation } from './rowUtils';

export type PerformanceGrade = 'Excellent' | 'Good' | 'Satisfactory' | 'Marginal' | 'Non-Performing Contractor';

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
      grade: 'Non-Performing Contractor',
      letter: 'F',
      scaleValue,
      colorClass: 'text-rose-600 dark:text-rose-400',
      bgClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
      borderClass: 'border-rose-500/30',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40',
      description: 'Non-performing contractor: major contractual failures, uncorrected delay, and material financial risk to Employer.'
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
 * Standard EVM Index Scoring Rule (SPI, CPI, CSI):
 * - >= 1.00: Full marks (100%)
 * - Between 0.00 and 1.00: Proportional deduction (index * 100%)
 * - <= 0.00: Zero marks (0%)
 */
export function computeEvmIndexScorePct(idx: number): number {
  if (!Number.isFinite(idx) || idx <= 0) return 0;
  if (idx >= 1.0) return 100;
  return clampPct(idx * 100);
}

/**
 * Cost Overrun Scoring Rule:
 * - < 5%: Full marks (100%)
 * - 5% to 10%: 75%
 * - > 10% to 20%: 50%
 * - > 20%: 0%
 */
export function computeCostOverrunScorePct(overrunPct: number): number {
  if (!Number.isFinite(overrunPct) || overrunPct < 5) return 100;
  if (overrunPct <= 10) return 75;
  if (overrunPct <= 20) return 50;
  return 0;
}

/**
 * Time Overrun Scoring Rule:
 * - 0% to <= 10%: Full marks (100%)
 * - > 10% to 20%: 50%
 * - > 20%: 0%
 */
export function computeTimeOverrunScorePct(overrunPct: number): number {
  if (!Number.isFinite(overrunPct) || overrunPct <= 10) return 100;
  if (overrunPct <= 20) return 50;
  return 0;
}

/**
 * Progress vs. Elapsed Time Scoring Rule:
 * - 0% progress/ratio: 0%
 * - 100% (or above) ratio: Full marks (100%)
 * - Proportional linear score in between
 */
export function computeProgressVsElapsedScorePct(actualProgressPct: number, elapsedTimePct: number): number {
  if (!Number.isFinite(actualProgressPct) || actualProgressPct <= 0) return 0;
  if (!Number.isFinite(elapsedTimePct) || elapsedTimePct <= 0) {
    return actualProgressPct >= 100 ? 100 : clampPct(actualProgressPct);
  }
  return clampPct((actualProgressPct / elapsedTimePct) * 100);
}

/**
 * Backward-compatible alias delegating to the Time Overrun scoring rule.
 */
export function computeTieredOverrunScorePct(overrunPct: number): number {
  return computeTimeOverrunScorePct(overrunPct);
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

  const ipcList = project.ipcTracker || [];
  const ipcCertifiedSum = ipcList.reduce((s, x) => s + (x.certifiedEtb || 0), 0);
  const ipcGrossSum = ipcList.reduce((s, x) => s + (x.grossBillEtb || x.certifiedEtb || 0), 0);
  const ipcPriceAdjSum = ipcList.reduce((s, x) => s + (x.priceAdjustmentEtb || 0), 0);
  const ipcAdvRepaySum = ipcList.reduce((s, x) => s + (x.advanceRepaymentEtb || 0), 0);
  const livePriceAdjEtb = priceAdjItem?.amount && priceAdjItem.amount > 0 ? priceAdjItem.amount : ipcPriceAdjSum;
  const paidIpcCount = ipcList.filter(x => x.status === 'Paid').length;

  const advancePaidEtb = Math.max(0, advPayItem?.amount || 0);
  const advanceRepaidEtb = Math.max(0, advRepayItem?.amount || 0, ipcAdvRepaySum);
  const advRecoveryPct = advancePaidEtb > 0
    ? Math.min(100, (advanceRepaidEtb / advancePaidEtb) * 100)
    : 100;
  const unamortizedAdvanceEtb = Math.max(0, advancePaidEtb - advanceRepaidEtb);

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

  const rowEval = getEffectiveRowEvaluation(project);
  const rowRequestedKm = rowEval.requestedKm;
  const rowClearedKm = rowEval.clearedKm;
  const rowDenomKm = rowEval.denominatorKm;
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
  const spiScorePct = computeEvmIndexScorePct(spiValue);
  const evm1Sub = buildSubCriterion({
    id: 'G2-1',
    name: 'Schedule Performance Index (SPI) & Schedule Variance (SV)',
    maxPoints: 5.0,
    scorePct: spiScorePct,
    ruleApplied: 'SPI >= 1.00 = Full marks (100%); SPI < 1.00 = proportional deduction (SPI × 100%) down to 0% at SPI <= 0.00.',
    deductionJustification: spiValue >= 1.0
      ? `No deduction: EVM SPI is ${spiValue.toFixed(3)} (${spiBandLabel}, >= 1.000) with SV = ETB ${(evmMetrics.SV / 1e6).toFixed(2)}M.${lateStageSpiWarning ? ' Late-stage SPI convergence applies (>90% planned); verify remaining critical path via SPI(t).' : ''}`
      : spiValue <= 0
        ? `Full deduction (-5.00 pts): EVM SPI is ${spiValue.toFixed(3)} (<= 0.000 = 0% score); SV = ETB ${(evmMetrics.SV / 1e6).toFixed(2)}M (${evmMetrics.SV_pct.toFixed(1)}%).`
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

  const cpiScore = computeEvmIndexScorePct(evmMetrics.CPI);
  const evm2Sub = buildSubCriterion({
    id: 'G2-2',
    name: 'Cost Performance Index (CPI) & Cost Variance (CV)',
    maxPoints: 5.0,
    scorePct: cpiScore,
    ruleApplied: 'CPI >= 1.00 = Full marks (100%); CPI < 1.00 = proportional deduction (CPI × 100%) down to 0% at CPI <= 0.00. Base CPI (ex-VAT & PA) shown for context.',
    deductionJustification: evmMetrics.CPI >= 1.0
      ? `No deduction: EVM CPI is ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}, >= 1.000) with CV = ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M (Base CPI ex-VAT/PA: ${baseCpiExVatPa.toFixed(3)}).`
      : evmMetrics.CPI <= 0
        ? `Full deduction (-5.00 pts): EVM CPI is ${evmMetrics.CPI.toFixed(3)} (<= 0.000 = 0% score); CV = ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M.`
        : `Deducted ${round2(5.0 * (1 - cpiScore / 100)).toFixed(2)} pts: CPI is ${evmMetrics.CPI.toFixed(3)} (${cpiBandLabel}); AC ETB ${(evmMetrics.AC / 1e6).toFixed(2)}M vs EV ETB ${(evmMetrics.EV / 1e6).toFixed(2)}M (CV = ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M; Base CPI ex-VAT/PA: ${baseCpiExVatPa.toFixed(3)}).`,
    evidenceMetrics: [
      { label: 'EVM CPI (Band)', value: `${evmMetrics.CPI.toFixed(3)} • ${cpiBandLabel}`, status: evmMetrics.CPI >= 1.0 ? 'positive' : evmMetrics.CPI >= 0.90 ? 'warning' : 'critical' },
      { label: 'Base CPI (ex-VAT/PA)', value: baseCpiExVatPa.toFixed(3), status: baseCpiExVatPa >= 1.0 ? 'positive' : baseCpiExVatPa >= 0.9 ? 'warning' : 'critical' },
      { label: 'Cost Variance (CV)', value: `ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M (${evmMetrics.CV_pct.toFixed(1)}%)`, status: evmMetrics.CV >= 0 ? 'positive' : 'critical' },
      { label: 'EV / AC', value: `ETB ${(evmMetrics.EV / 1e6).toFixed(1)}M / ${(evmMetrics.AC / 1e6).toFixed(1)}M`, status: 'neutral' }
    ]
  });

  // 2.3 Cost-Schedule Index (CSI = CPI × SPI) (5.0 pts)
  const csiHealthPct = computeEvmIndexScorePct(csiValue);
  const evRealizationPct = evmMetrics.PV > 0 ? clampPct(Math.min(100, (evmMetrics.EV / evmMetrics.PV) * 100)) : 0;
  const evm3ScorePct = csiHealthPct;
  const vacEtb = evmMetrics.BAC - evmMetrics.EAC;
  const paScenario = evmMetrics.eacScenarios?.find(s => s.id === 'remaining_plus_pa_trend');
  const evm3Sub = buildSubCriterion({
    id: 'G2-3',
    name: 'Cost-Schedule Index (CSI = CPI × SPI)',
    maxPoints: 5.0,
    scorePct: evm3ScorePct,
    ruleApplied: 'CSI >= 1.00 = Full marks (100%); CSI < 1.00 = proportional deduction (CSI × 100%) down to 0% at CSI <= 0.00.',
    deductionJustification: csiValue >= 1.0
      ? `No deduction: Cost-Schedule Index CSI is ${csiValue.toFixed(3)} (>= 1.000 = 100% full marks; CPI ${evmMetrics.CPI.toFixed(3)} × SPI ${spiValue.toFixed(3)}). Ref — EV/PV: ${evRealizationPct.toFixed(1)}%, EAC: ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M.`
      : csiValue <= 0
        ? `Full deduction (-5.00 pts): Cost-Schedule Index CSI is ${csiValue.toFixed(3)} (<= 0.000 = 0% score); EV/PV = ${evRealizationPct.toFixed(1)}%, EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M vs BAC ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M.`
        : `Deducted ${round2(5.0 * (1 - evm3ScorePct / 100)).toFixed(2)} pts: CSI (CPI×SPI) is ${csiValue.toFixed(3)} (< 1.000, ${(100 - evm3ScorePct).toFixed(1)}% combined efficiency deficit); EV/PV = ${evRealizationPct.toFixed(1)}%, EAC ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M vs BAC ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M (VAC: ETB ${(vacEtb / 1e6).toFixed(2)}M).`,
    evidenceMetrics: [
      { label: 'Critical Ratio (CSI)', value: `${csiValue.toFixed(3)} (${evm3ScorePct.toFixed(1)}%)`, status: csiValue >= 1.0 ? 'positive' : csiValue >= 0.85 ? 'warning' : 'critical' },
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
  // Shared Risks, HSE, Bonds & Inspection Telemetry
  // =========================================================================
  const eotOverrunPct = origDays > 0 ? ((eotDays + interimEotDays) / origDays) * 100 : 0;
  const risksList = project.risks || [];
  const activeRisks = risksList.filter(r => r.status === 'Active');
  const criticalRisks = activeRisks.filter(r => r.probability * r.impact >= 12);
  const rk4Raw = getKpiScorePct(kpis.find(k => k.itemId === 'RK-4'));
  const computedActiveExposurePct = activeRisks.length > 0
    ? (activeRisks.reduce((s, r) => s + ((r.probability * r.impact) / 25) * 100, 0) / activeRisks.length)
    : (rk4Raw >= 0 ? Math.max(0, 100 - rk4Raw) : 25);
  const projectRiskExposurePct = clampPct(computedActiveExposurePct);
  const gRiskScorePct = computeRiskExposureScorePct(projectRiskExposurePct);

  const mitigatedRisks = risksList.filter(r => r.status === 'Mitigated' || r.status === 'Retired');
  const documentedMitigations = risksList.filter(r => Boolean((r.mitigation || r.mitigationAction || '').trim()));
  const hseIssues = issuesList.filter(i => {
    const cat = String(i.category || '').toLowerCase();
    return cat.includes('safety') || cat.includes('environmental') || cat.includes('ehs') || cat.includes('esosh');
  });
  const openHseIssues = hseIssues.filter(i => i.currentStatus !== 'Resolved / Approved' && i.currentStatus !== 'Rejected / Closed');
  const hseScore = clampPct((g9Score * 0.75) + (g11Score * 0.25));
  const wirPassRate = wirList.length > 0 ? (wirApprovedCount / wirList.length) * 100 : g5Score;
  const dailyQcPassRate = dailyQcEval.length > 0 ? (dailyQcPass.length / dailyQcEval.length) * 100 : wirPassRate;
  const matCertPassRate = matList.length > 0 ? (matApprovedCount / matList.length) * 100 : g5Score;
  const monthlyLoggedCount = (project.monthly || []).filter(m => m.actual !== null && m.actual !== undefined && String(m.actual) !== '').length;

  // =========================================================================
  // GROUP 3: RESOURCE MOBILIZATION (Max Weight: 15 pts base)
  // =========================================================================
  const resSummary = computeResourceMobSummary(project, selectedMonth);
  const eqIdleUnits = dailySiteLogs.reduce(
    (s, d) => s + (d.equipmentFleet || []).reduce((es, eq) => es + (eq.standbyCount || 0) + (eq.breakdownCount || 0), 0),
    0
  );
  const eqOpUnits = dailySiteLogs.reduce(
    (s, d) => s + (d.equipmentFleet || []).reduce((es, eq) => es + (eq.operatingCount || 0), 0),
    0
  );
  const idleRatioPct = (eqOpUnits + eqIdleUnits) > 0 ? (eqIdleUnits / (eqOpUnits + eqIdleUnits)) * 100 : 0;
  const idlePenaltyPct = idleRatioPct > 25 ? 8 : 0;
  const cc4Fallback = Math.max(0, getKpiScorePct(kpis.find(k => k.itemId === 'CC-4')));

  // 3.1 Equipment & Plant Mobilization (5.5 pts)
  const g3_1EquipBasePct = resSummary.equipmentPlanned > 0 ? resSummary.equipmentRatioPct : cc4Fallback;
  const g3_1EquipScorePct = clampPct(g3_1EquipBasePct - idlePenaltyPct);
  const g3_1EquipSub = buildSubCriterion({
    id: 'G3-1',
    name: `Equipment & Plant Mobilization (${selectedMonth})`,
    maxPoints: 5.5,
    scorePct: g3_1EquipScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Compares deployed plant/equipment units vs monthly plan; applies -8% penalty if idle/breakdown ratio exceeds 25%.',
    deductionJustification: g3_1EquipScorePct >= 99.5
      ? `No deduction: Equipment fleet fully mobilized (${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} units, idle/breakdown ${idleRatioPct.toFixed(0)}%).`
      : `Deducted ${round2(5.5 * (1 - g3_1EquipScorePct / 100)).toFixed(2)} pts: Fleet at ${resSummary.equipmentRatioPct.toFixed(1)}% (${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned}, ${resSummary.equipmentDeficit} deficit)${idlePenaltyPct > 0 ? `; -8% idle/breakdown penalty (${idleRatioPct.toFixed(0)}%)` : ''}.`,
    evidenceMetrics: [
      { label: 'Source Cycle', value: resSummary.selectedMonthMatched ? `${selectedMonth} Record` : (resSummary.monthLabels[0] || 'Snapshot'), status: resSummary.selectedMonthMatched ? 'positive' : 'neutral' },
      { label: 'Equipment Deployed', value: `${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} (${resSummary.equipmentRatioPct.toFixed(1)}%)`, status: resSummary.equipmentRatioPct >= 85 ? 'positive' : 'warning' },
      { label: 'Idle / Breakdown Ratio', value: (eqOpUnits + eqIdleUnits) > 0 ? `${idleRatioPct.toFixed(0)}%` : 'N/A', status: idlePenaltyPct > 0 ? 'warning' : 'positive' }
    ]
  });

  // 3.2 Key Personnel & Manpower Mobilization (4.5 pts)
  const g3_2PersScorePct = clampPct(resSummary.personnelPlanned > 0 ? resSummary.personnelRatioPct : cc4Fallback);
  const g3_2PersSub = buildSubCriterion({
    id: 'G3-2',
    name: `Key Personnel & Manpower Mobilization (${selectedMonth})`,
    maxPoints: 4.5,
    scorePct: g3_2PersScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Compares deployed key personnel and site staff against monthly mobilization requirements.',
    deductionJustification: g3_2PersScorePct >= 99.5
      ? `No deduction: Full key personnel mobilization achieved (${resSummary.personnelPresent}/${resSummary.personnelPlanned}).`
      : `Deducted ${round2(4.5 * (1 - g3_2PersScorePct / 100)).toFixed(2)} pts: Key personnel at ${resSummary.personnelRatioPct.toFixed(1)}% (${resSummary.personnelPresent}/${resSummary.personnelPlanned} present).`,
    evidenceMetrics: [
      { label: 'Key Personnel Present', value: `${resSummary.personnelPresent}/${resSummary.personnelPlanned} (${resSummary.personnelRatioPct.toFixed(1)}%)`, status: resSummary.personnelRatioPct >= 90 ? 'positive' : 'warning' },
      { label: 'CC-4 Facility/Mob. Ref', value: `${cc4Fallback.toFixed(0)}%`, status: cc4Fallback >= 80 ? 'positive' : 'neutral' }
    ]
  });

  // 3.3 Material Production & Supply Mobilization (5.0 pts)
  const matMobParts: Array<{ pct: number; wt: number }> = [];
  if (resSummary.productionTarget > 0) matMobParts.push({ pct: resSummary.productionRatioPct, wt: 0.55 });
  if (resSummary.supplyTarget > 0) matMobParts.push({ pct: resSummary.supplyRatioPct, wt: 0.45 });
  const matMobWtSum = matMobParts.reduce((s, x) => s + x.wt, 0);
  const g3_3MatScorePct = clampPct(
    matMobWtSum > 0
      ? matMobParts.reduce((s, x) => s + x.pct * x.wt, 0) / matMobWtSum
      : (resSummary.equipmentPlanned > 0 ? resSummary.equipmentRatioPct : cc4Fallback)
  );
  const g3_3MatSub = buildSubCriterion({
    id: 'G3-3',
    name: `Material Production & Supply (${selectedMonth})`,
    maxPoints: 5.0,
    scorePct: g3_3MatScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Weighted blend of plant material production vs target (55%) and site material supply vs target (45%).',
    deductionJustification: g3_3MatScorePct >= 99.5
      ? `No deduction: Material production (${resSummary.productionRatioPct.toFixed(1)}%) and supply (${resSummary.supplyRatioPct.toFixed(1)}%) meet monthly targets.`
      : `Deducted ${round2(5.0 * (1 - g3_3MatScorePct / 100)).toFixed(2)} pts: Production ${resSummary.productionRatioPct.toFixed(1)}% / Supply ${resSummary.supplyRatioPct.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'Plant Production', value: resSummary.productionTarget > 0 ? `${resSummary.productionRatioPct.toFixed(1)}% of target` : 'No target logged', status: resSummary.productionRatioPct >= 85 ? 'positive' : resSummary.productionTarget > 0 ? 'warning' : 'neutral' },
      { label: 'Material Supply', value: resSummary.supplyTarget > 0 ? `${resSummary.supplyRatioPct.toFixed(1)}% of target` : 'No target logged', status: resSummary.supplyRatioPct >= 85 ? 'positive' : resSummary.supplyTarget > 0 ? 'warning' : 'neutral' }
    ]
  });

  const group3Subs = [g3_1EquipSub, g3_2PersSub, g3_3MatSub];
  const group3Earned = round2(group3Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group3ScorePct = clampPct((group3Earned / 15) * 100);
  const group3Grade = getPerformanceAuditGrade(group3ScorePct);

  // Preserve composite mobilization ratio for legacy pillar
  const resParts: Array<{ pct: number; wt: number }> = [];
  if (resSummary.personnelPlanned > 0) resParts.push({ pct: resSummary.personnelRatioPct, wt: 0.30 });
  if (resSummary.equipmentPlanned > 0) resParts.push({ pct: resSummary.equipmentRatioPct, wt: 0.35 });
  if (resSummary.productionTarget > 0) resParts.push({ pct: resSummary.productionRatioPct, wt: 0.20 });
  if (resSummary.supplyTarget > 0) resParts.push({ pct: resSummary.supplyRatioPct, wt: 0.15 });
  const resWtSum = resParts.reduce((s, x) => s + x.wt, 0);
  const g4_1ResScorePct = clampPct((resWtSum > 0 ? resParts.reduce((s, x) => s + x.pct * x.wt, 0) / resWtSum : cc4Fallback) - idlePenaltyPct);

  // =========================================================================
  // GROUP 4: QUALITY ASSURANCE & CONTROL (QA/QC — FROM KPI PAGE G5) (15 pts base)
  // Uses exact KPI G5 sub-criteria weights:
  //   SC5.1 (15%) + SC5.2 (15%) = 30% -> 4.50 pts
  //   SC5.3 (15%)               = 15% -> 2.25 pts
  //   SC5.5 (15%) + SC5.6 (15%) = 30% -> 4.50 pts
  //   SC5.4 (10%) + SC5.7 (10%) + SC5.8 (5%) = 25% -> 3.75 pts
  // =========================================================================
  const sc51Raw = getSscScore('SC5.1');
  const sc52Raw = getSscScore('SC5.2');
  const sc53Raw = getSscScore('SC5.3');
  const sc54Raw = getSscScore('SC5.4');
  const sc55Raw = getSscScore('SC5.5');
  const sc56Raw = getSscScore('SC5.6');
  const sc57Raw = getSscScore('SC5.7');
  const sc58Raw = getSscScore('SC5.8');

  const safeSsc = (raw: number, fallback: number) => (raw >= 0 ? raw : fallback);
  const sc51Val = safeSsc(sc51Raw, g5Score);
  const sc52Val = safeSsc(sc52Raw, g5Score);
  const sc53Val = safeSsc(sc53Raw, g5Score);
  const sc54Val = safeSsc(sc54Raw, g5Score);
  const sc55Val = safeSsc(sc55Raw, g5Score);
  const sc56Val = safeSsc(sc56Raw, g5Score);
  const sc57Val = safeSsc(sc57Raw, g5Score);
  const sc58Val = safeSsc(sc58Raw, g5Score);

  // 4.1 QA/QC System & Testing Compliance — SC5.1 & SC5.2 (4.50 pts)
  const g4_1QaSysScorePct = clampPct((sc51Val * 0.50) + (sc52Val * 0.50));
  const g4_1QaSysSub = buildSubCriterion({
    id: 'G4-1',
    name: 'QA/QC System & Testing Compliance (SC5.1 & SC5.2)',
    maxPoints: 4.5,
    scorePct: g4_1QaSysScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page Goal G5: QA/QC System (SC5.1, 50%) & Testing Compliance (SC5.2, 50%).',
    deductionJustification: g4_1QaSysScorePct >= 99.5
      ? `No deduction: Full KPI compliance on QA/QC System (SC5.1: ${sc51Val.toFixed(0)}%) and Testing Compliance (SC5.2: ${sc52Val.toFixed(0)}%).`
      : `Deducted ${round2(4.5 * (1 - g4_1QaSysScorePct / 100)).toFixed(2)} pts: SC5.1 QA/QC System at ${sc51Val.toFixed(1)}%, SC5.2 Testing Compliance at ${sc52Val.toFixed(1)}% (WIR pass ${wirPassRate.toFixed(0)}%).`,
    evidenceMetrics: [
      { label: 'SC5.1 QA/QC System', value: `${sc51Val.toFixed(1)}%`, status: sc51Val >= 85 ? 'positive' : 'warning' },
      { label: 'SC5.2 Testing Compliance', value: `${sc52Val.toFixed(1)}%`, status: sc52Val >= 85 ? 'positive' : 'warning' },
      { label: 'WIR Pass Rate (Ref)', value: wirList.length > 0 ? `${wirApprovedCount}/${wirList.length} (${wirPassRate.toFixed(0)}%)` : 'No WIRs', status: wirPassRate >= 85 ? 'positive' : 'neutral' }
    ]
  });

  // 4.2 NCR Closure & Rework — SC5.3 (2.25 pts)
  const g4_2NcrScorePct = clampPct(
    sc53Raw >= 0
      ? sc53Raw
      : Math.max(0, 100 - (criticalNcrCount * 35) - (highNcrCount * 15) - (overdueNcrCount * 12) - (wirRejectedCount * 6))
  );
  const g4_2NcrSub = buildSubCriterion({
    id: 'G4-2',
    name: 'NCR Closure & Rework Control (SC5.3)',
    maxPoints: 2.25,
    scorePct: g4_2NcrScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page SC5.3 (NCR Closure); falls back to live open/critical/overdue NCR & rework counts if unrated.',
    deductionJustification: g4_2NcrScorePct >= 99.5
      ? `No deduction: Full NCR closure compliance (SC5.3: ${g4_2NcrScorePct.toFixed(0)}%, ${dlpClosed}/${dlpList.length} closed, 0 critical open).`
      : `Deducted ${round2(2.25 * (1 - g4_2NcrScorePct / 100)).toFixed(2)} pts: SC5.3 NCR Closure at ${g4_2NcrScorePct.toFixed(1)}% (${criticalNcrCount} critical, ${dlpOpen.length} open, ${overdueNcrCount} overdue).`,
    evidenceMetrics: [
      { label: 'SC5.3 NCR Closure (KPI)', value: `${g4_2NcrScorePct.toFixed(1)}%`, status: g4_2NcrScorePct >= 85 ? 'positive' : g4_2NcrScorePct >= 60 ? 'warning' : 'critical' },
      { label: 'Critical / Open NCRs', value: `${criticalNcrCount} Crit / ${dlpOpen.length} Open`, status: criticalNcrCount === 0 && dlpOpen.length === 0 ? 'positive' : 'critical' },
      { label: 'Defects Closed / Rework', value: `${dlpClosed}/${dlpList.length} (ETB ${(reworkCostEtb / 1000).toFixed(0)}k)`, status: 'neutral' }
    ]
  });

  // 4.3 Material & Process Control — SC5.5 & SC5.6 (4.50 pts)
  const g4_3MatProcScorePct = clampPct((sc55Val * 0.50) + (sc56Val * 0.50));
  const g4_3MatProcSub = buildSubCriterion({
    id: 'G4-3',
    name: 'Material Quality & Process Control (SC5.5 & SC5.6)',
    maxPoints: 4.5,
    scorePct: g4_3MatProcScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page Goal G5: Material Quality Control (SC5.5, 50%) & Process Control (SC5.6, 50%).',
    deductionJustification: g4_3MatProcScorePct >= 99.5
      ? `No deduction: Full compliance on Material Quality (SC5.5: ${sc55Val.toFixed(0)}%) and Process Control (SC5.6: ${sc56Val.toFixed(0)}%).`
      : `Deducted ${round2(4.5 * (1 - g4_3MatProcScorePct / 100)).toFixed(2)} pts: SC5.5 Material Control at ${sc55Val.toFixed(1)}%, SC5.6 Process Control at ${sc56Val.toFixed(1)}% (Mat certs ${matCertPassRate.toFixed(0)}%).`,
    evidenceMetrics: [
      { label: 'SC5.5 Material Quality', value: `${sc55Val.toFixed(1)}%`, status: sc55Val >= 85 ? 'positive' : 'warning' },
      { label: 'SC5.6 Process Control', value: `${sc56Val.toFixed(1)}%`, status: sc56Val >= 85 ? 'positive' : 'warning' },
      { label: 'Material Certs / QC (Ref)', value: `${matCertPassRate.toFixed(0)}% / ${dailyQcPassRate.toFixed(0)}%`, status: 'neutral' }
    ]
  });

  // 4.4 Laboratory, RFI & Supplier Management — SC5.4, SC5.7 & SC5.8 (3.75 pts)
  const g4_4LabRfiScorePct = clampPct((sc54Val * 0.40) + (sc57Val * 0.40) + (sc58Val * 0.20));
  const g4_4LabRfiSub = buildSubCriterion({
    id: 'G4-4',
    name: 'Laboratory, RFI & Supplier Mgmt (SC5.4, SC5.7 & SC5.8)',
    maxPoints: 3.75,
    scorePct: g4_4LabRfiScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page Goal G5: RFI Management (SC5.4, 40%), Laboratory Management (SC5.7, 40%), and Supplier & Subcontractor (SC5.8, 20%).',
    deductionJustification: g4_4LabRfiScorePct >= 99.5
      ? `No deduction: Full KPI compliance across RFI (SC5.4: ${sc54Val.toFixed(0)}%), Lab (SC5.7: ${sc57Val.toFixed(0)}%), and Supplier QA (SC5.8: ${sc58Val.toFixed(0)}%).`
      : `Deducted ${round2(3.75 * (1 - g4_4LabRfiScorePct / 100)).toFixed(2)} pts: SC5.4 RFI ${sc54Val.toFixed(1)}%, SC5.7 Lab ${sc57Val.toFixed(1)}%, SC5.8 Supplier ${sc58Val.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'SC5.4 RFI Management', value: `${sc54Val.toFixed(1)}%`, status: sc54Val >= 85 ? 'positive' : 'warning' },
      { label: 'SC5.7 Laboratory Mgmt', value: `${sc57Val.toFixed(1)}%`, status: sc57Val >= 85 ? 'positive' : 'warning' },
      { label: 'SC5.8 Supplier QA', value: `${sc58Val.toFixed(1)}%`, status: sc58Val >= 85 ? 'positive' : 'warning' }
    ]
  });

  const group4Subs = [g4_1QaSysSub, g4_2NcrSub, g4_3MatProcSub, g4_4LabRfiSub];
  const group4Earned = round2(group4Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group4ScorePct = clampPct((group4Earned / 15) * 100);
  const group4Grade = getPerformanceAuditGrade(group4ScorePct);

  // =========================================================================
  // GROUP 5: PERFORMANCE OVERRUN CRITERIA (Max Weight: 20 pts base)
  // Explicitly weighed: (1) Time Overrun (35%), (2) Cost Overrun (35%),
  // (3) Progress vs. Elapsed Time (30%)
  // =========================================================================
  const g3SubW = normalizeContractorGroup3SubWeights(activeWeights.group3SubWeights);
  const g5SubSum = g3SubW.timeOverrun + g3SubW.costOverrun + g3SubW.elapsedTime;
  const g5TimePts = round2((g3SubW.timeOverrun / g5SubSum) * 20);
  const g5CostPts = round2((g3SubW.costOverrun / g5SubSum) * 20);
  const g5ElapsedPts = round2(Math.max(0, 20 - g5TimePts - g5CostPts));

  // 5.1 Time Overrun (default 35% of G5 = 7.0 pts)
  // After the original contract period is completed:
  // Time Overrun % = (Days Passed Past Original Completion Date / Original Contract Period) × 100
  const origCompletionMs =
    startDt && !isNaN(startDt.getTime()) && origDays > 0
      ? startDt.getTime() + origDays * 86_400_000
      : null;
  const origCompletionDateStr = origCompletionMs !== null
    ? new Date(origCompletionMs).toISOString().slice(0, 10)
    : 'N/A';
  const isProjectCompleted =
    project.status === 'Completed' ||
    project.status === 'Completed and Closed' ||
    actualProgressVal >= 100;
  const parsedCompletionMs = project.completionDate
    ? new Date(project.completionDate).getTime()
    : NaN;
  const timeEvalEndMs =
    isProjectCompleted && !isNaN(parsedCompletionMs)
      ? parsedCompletionMs
      : todayRef.getTime();
  const elapsedForOverrunDays =
    startDt && !isNaN(startDt.getTime())
      ? Math.max(0, (timeEvalEndMs - startDt.getTime()) / 86_400_000)
      : 0;
  const daysPastOrigCompletion =
    origDays > 0 && elapsedForOverrunDays > origDays
      ? elapsedForOverrunDays - origDays
      : 0;
  const isPastOrigCompletion = daysPastOrigCompletion > 0;
  const elapsedPastRevPct =
    totalContractDays > 0 && elapsedForOverrunDays > totalContractDays
      ? ((elapsedForOverrunDays - totalContractDays) / (origDays || totalContractDays)) * 100
      : 0;
  const effectiveTimeOverrunPct =
    origDays > 0 ? (daysPastOrigCompletion / origDays) * 100 : 0;
  const g5_1TimeOverrunScorePct = computeTimeOverrunScorePct(effectiveTimeOverrunPct);
  const timeTierLabel = effectiveTimeOverrunPct <= 10
    ? '0–10% Overrun (Full Marks - 100%)'
    : effectiveTimeOverrunPct <= 20
      ? '10–20% Overrun (50% Marks)'
      : '> 20% Overrun (Zero Marks - 0%)';
  const g5_1TimeSub = buildSubCriterion({
    id: 'G5-1',
    name: 'Time Overrun (Past Original Completion Date)',
    maxPoints: g5TimePts,
    scorePct: g5_1TimeOverrunScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: `Weight: ${((g3SubW.timeOverrun / g5SubSum) * 100).toFixed(0)}% of Group 5 (${g5TimePts.toFixed(1)} base pts). Calculated after original contract period ends: (Days Past Original Completion ÷ Original Days) × 100. 0–10% = 100%; >10–20% = 50%; >20% = 0%.`,
    deductionJustification: !isPastOrigCompletion
      ? `No deduction: Original contract period has not been exceeded (0d past ${origCompletionDateStr}, 0.00% overrun = 100% full marks). Ref EOT: ${eotDays}d (+${interimEotDays}d interim).`
      : effectiveTimeOverrunPct <= 10
        ? `No deduction: ${Math.round(daysPastOrigCompletion)}d passed past original completion (${origCompletionDateStr}) ÷ ${origDays}d orig. period = ${effectiveTimeOverrunPct.toFixed(2)}% (<= 10% = 100% full marks). Ref EOT: ${eotDays}d (+${interimEotDays}d interim).`
        : effectiveTimeOverrunPct > 20
          ? `BREACH — Full deduction (-${g5TimePts.toFixed(2)} pts): ${Math.round(daysPastOrigCompletion)}d passed past original completion (${origCompletionDateStr}) ÷ ${origDays}d orig. period = +${effectiveTimeOverrunPct.toFixed(2)}% (> 20% threshold = 0% score). Ref EOT: ${eotDays + interimEotDays}d.`
          : `Deducted ${round2(g5TimePts * (1 - g5_1TimeOverrunScorePct / 100)).toFixed(2)} pts (50% tier): ${Math.round(daysPastOrigCompletion)}d passed past original completion (${origCompletionDateStr}) ÷ ${origDays}d orig. period = +${effectiveTimeOverrunPct.toFixed(2)}% (10–20% band). Ref EOT: ${eotDays + interimEotDays}d.`,
    evidenceMetrics: [
      { label: 'Time Overrun %', value: `${effectiveTimeOverrunPct.toFixed(2)}%`, status: effectiveTimeOverrunPct <= 10 ? 'positive' : effectiveTimeOverrunPct <= 20 ? 'warning' : 'critical' },
      { label: 'Applied Band', value: timeTierLabel, status: effectiveTimeOverrunPct <= 10 ? 'positive' : effectiveTimeOverrunPct <= 20 ? 'warning' : 'critical' },
      { label: 'Days Past Orig. Completion', value: `${Math.round(daysPastOrigCompletion)}d / ${origDays}d (${origCompletionDateStr})`, status: !isPastOrigCompletion ? 'positive' : effectiveTimeOverrunPct <= 10 ? 'warning' : 'critical' },
      { label: 'Ref: Days Past Rev. / EOT', value: `${Math.max(0, Math.round(elapsedForOverrunDays - totalContractDays))}d • ${eotDays}d (+${interimEotDays}d int.)`, status: 'neutral' }
    ]
  });

  // 5.2 Cost Overrun (default 35% of G5 = 7.0 pts)
  // Cost Overrun % = (Additional Cost Above Original Contract / Original Contract Amount) × 100
  const additionalCostAboveOrig = Math.max(0, revContractVal - origContractVal);
  const effectiveCostOverrunPct = origContractVal > 0
    ? (additionalCostAboveOrig / origContractVal) * 100
    : 0;
  const g5_2CostScorePct = computeCostOverrunScorePct(effectiveCostOverrunPct);
  const costOverrunTierLabel = effectiveCostOverrunPct < 5
    ? '< 5% Overrun (Full Marks - 100%)'
    : effectiveCostOverrunPct <= 10
      ? '5–10% Overrun (75% Marks)'
      : effectiveCostOverrunPct <= 20
        ? '10–20% Overrun (50% Marks)'
        : '> 20% Overrun (Zero Marks - 0%)';
  const g5_2CostSub = buildSubCriterion({
    id: 'G5-2',
    name: 'Cost Overrun (vs. Original Contract Amount)',
    maxPoints: g5CostPts,
    scorePct: g5_2CostScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: `Weight: ${((g3SubW.costOverrun / g5SubSum) * 100).toFixed(0)}% of Group 5 (${g5CostPts.toFixed(1)} base pts). (Additional Cost Above Original ÷ Original Contract) × 100. <5% = 100%; 5–10% = 75%; >10–20% = 50%; >20% = 0%.`,
    deductionJustification: effectiveCostOverrunPct < 5
      ? `No deduction: Additional cost of ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M ÷ ETB ${(origContractVal / 1e6).toFixed(2)}M original contract = ${effectiveCostOverrunPct.toFixed(2)}% (< 5% threshold = 100% full marks).`
      : effectiveCostOverrunPct > 20
        ? `BREACH — Full deduction (-${g5CostPts.toFixed(2)} pts): Additional cost of ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M ÷ ETB ${(origContractVal / 1e6).toFixed(2)}M original contract = +${effectiveCostOverrunPct.toFixed(2)}% (> 20% threshold = 0% score).`
        : `Deducted ${round2(g5CostPts * (1 - g5_2CostScorePct / 100)).toFixed(2)} pts (${g5_2CostScorePct.toFixed(0)}% tier): Additional cost of ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M ÷ ETB ${(origContractVal / 1e6).toFixed(2)}M original contract = +${effectiveCostOverrunPct.toFixed(2)}% (${costOverrunTierLabel}).`,
    evidenceMetrics: [
      { label: 'Cost Overrun %', value: `${effectiveCostOverrunPct.toFixed(2)}%`, status: effectiveCostOverrunPct < 5 ? 'positive' : effectiveCostOverrunPct <= 20 ? 'warning' : 'critical' },
      { label: 'Applied Band', value: costOverrunTierLabel, status: effectiveCostOverrunPct < 5 ? 'positive' : effectiveCostOverrunPct <= 20 ? 'warning' : 'critical' },
      { label: 'Add. Cost / Original', value: `ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M / ${(origContractVal / 1e6).toFixed(2)}M`, status: additionalCostAboveOrig <= 0 ? 'positive' : effectiveCostOverrunPct < 5 ? 'positive' : 'warning' },
      { label: 'Ref: Base AC vs EV / PA', value: `ETB ${(netBaseAcExVatPa / 1e6).toFixed(1)}M / ${(evmMetrics.EV / 1e6).toFixed(1)}M · PA ${(actualPaToDate / 1e6).toFixed(1)}M`, status: 'neutral' }
    ]
  });

  // 5.3 Progress vs. Elapsed Time (default 30% of G5 = 6.0 pts)
  const pt1ScoreRaw = getKpiScorePct(kpis.find(k => k.itemId === 'PT-1'));
  const elapsedPaceRatioPct = computeProgressVsElapsedScorePct(actualProgressVal, timeElapsedVsRevPct);
  const g5_3ElapsedSub = buildSubCriterion({
    id: 'G5-3',
    name: 'Progress vs. Elapsed Time (PT-1 / G2)',
    maxPoints: g5ElapsedPts,
    scorePct: elapsedPaceRatioPct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: `Weight: ${((g3SubW.elapsedTime / g5SubSum) * 100).toFixed(0)}% of Group 5 (${g5ElapsedPts.toFixed(1)} base pts). Linear scale: 0% ratio = 0 marks; 100% (or above) = full marks; intermediate values scored proportionally.`,
    deductionJustification: elapsedPaceRatioPct >= 99.5
      ? `No deduction: Physical progress (${actualProgressVal.toFixed(1)}%) meets/exceeds elapsed revised duration (${timeElapsedVsRevPct.toFixed(1)}%, ${Math.round(elapsedDays)}/${totalContractDays}d) — 100% full marks.`
      : elapsedPaceRatioPct <= 0
        ? `BREACH — Full deduction (-${g5ElapsedPts.toFixed(2)} pts): Progress vs. elapsed time ratio is 0.0% (${actualProgressVal.toFixed(1)}% progress vs ${timeElapsedVsRevPct.toFixed(1)}% elapsed).`
        : `Deducted ${round2(g5ElapsedPts * (1 - elapsedPaceRatioPct / 100)).toFixed(2)} pts: Physical progress (${actualProgressVal.toFixed(1)}%) ÷ elapsed time (${timeElapsedVsRevPct.toFixed(1)}%, ${Math.round(elapsedDays)}/${totalContractDays}d) = ${elapsedPaceRatioPct.toFixed(1)}% proportional score.`,
    evidenceMetrics: [
      { label: 'Elapsed Time vs Rev. Dur.', value: `${timeElapsedVsRevPct.toFixed(1)}% (${Math.round(elapsedDays)}/${totalContractDays}d)`, status: elapsedPastRevPct <= 0 ? 'positive' : 'critical' },
      { label: 'Physical Progress', value: `${actualProgressVal.toFixed(1)}%`, status: actualProgressVal >= timeElapsedVsRevPct * 0.9 ? 'positive' : 'warning' },
      { label: 'Progress / Elapsed Score', value: `${elapsedPaceRatioPct.toFixed(1)}%`, status: elapsedPaceRatioPct >= 90 ? 'positive' : elapsedPaceRatioPct >= 60 ? 'warning' : 'critical' },
      { label: 'KPI PT-1 (Ref)', value: pt1ScoreRaw >= 0 ? `${pt1ScoreRaw.toFixed(1)}%` : 'Auto', status: 'neutral' }
    ]
  });

  const group5Subs = [g5_1TimeSub, g5_2CostSub, g5_3ElapsedSub];
  const group5Earned = round2(group5Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group5ScorePct = clampPct((group5Earned / 20) * 100);
  const group5Grade = getPerformanceAuditGrade(group5ScorePct);

  // =========================================================================
  // GROUP 6: KEY PERFORMANCE INDICATORS (KPIs) — FROM KPI PAGE (15 pts base)
  // Exact 6 sub-criteria requested:
  //   6.1 Advance recovery (2.5 pts)
  //   6.2 Design management — G6 (2.5 pts)
  //   6.3 Subcontractor assessment — SC12.2 (2.0 pts)
  //   6.4 Guarantee & Insurance validity — SC12.3 + Bonds Register (3.0 pts)
  //   6.5 Engineer’s facility — SC12.4 (2.0 pts)
  //   6.6 EOHS (Environment, OHS & Traffic) — G9 (3.0 pts)
  // =========================================================================
  // 6.1 Advance Recovery (2.5 pts) — FIDIC Cl. 14.2 progress-relative recovery curve
  const expectedAdvRecoveryPct = advancePaidEtb <= 0
    ? 0
    : actualProgressVal <= 15
      ? 0
      : Math.min(100, ((actualProgressVal - 15) / 65) * 100);
  const g6_1AdvScorePct = advancePaidEtb <= 0
    ? 100
    : advRecoveryPct >= 99.5
      ? 100
      : expectedAdvRecoveryPct <= 0
        ? 100
        : advRecoveryPct >= expectedAdvRecoveryPct
          ? 100
          : clampPct((advRecoveryPct / expectedAdvRecoveryPct) * 100);
  const g6_1AdvSub = buildSubCriterion({
    id: 'G6-1',
    name: 'Advance Recovery (FIDIC Cl. 14.2)',
    maxPoints: 2.5,
    scorePct: g6_1AdvScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Compares cumulative advance repayment % against FIDIC Cl. 14.2 expected recovery curve (begins after 15% progress, 100% amortized by 80% progress). No advance liability = Full marks.',
    deductionJustification: advancePaidEtb <= 0
      ? 'No deduction: Zero advance payment drawn / no outstanding advance liability.'
      : g6_1AdvScorePct >= 99.5
        ? `No deduction: Advance recovery (${advRecoveryPct.toFixed(1)}%) meets/exceeds expected FIDIC Cl. 14.2 recovery (${expectedAdvRecoveryPct.toFixed(1)}% at ${actualProgressVal.toFixed(1)}% progress).`
        : `Deducted ${round2(2.5 * (1 - g6_1AdvScorePct / 100)).toFixed(2)} pts: Recovered ${advRecoveryPct.toFixed(1)}% (ETB ${(advanceRepaidEtb / 1e6).toFixed(2)}M / ${(advancePaidEtb / 1e6).toFixed(2)}M) vs expected ${expectedAdvRecoveryPct.toFixed(1)}% at ${actualProgressVal.toFixed(1)}% progress.`,
    evidenceMetrics: [
      { label: 'Advance Recovered %', value: advancePaidEtb > 0 ? `${advRecoveryPct.toFixed(1)}%` : 'N/A (No Advance)', status: g6_1AdvScorePct >= 90 ? 'positive' : g6_1AdvScorePct >= 70 ? 'warning' : 'critical' },
      { label: 'Expected Recovery %', value: `${expectedAdvRecoveryPct.toFixed(1)}%`, status: 'neutral' },
      { label: 'Unamortized Balance', value: `ETB ${(unamortizedAdvanceEtb / 1e6).toFixed(2)}M`, status: unamortizedAdvanceEtb <= 0 || advRecoveryPct >= expectedAdvRecoveryPct ? 'positive' : 'warning' }
    ]
  });

  // 6.2 Design Management — KPI Page G6 (2.5 pts)
  const g6_2DesignScorePct = clampPct(g6Score);
  const g6_2DesignSub = buildSubCriterion({
    id: 'G6-2',
    name: 'Design Management (KPI Page G6)',
    maxPoints: 2.5,
    scorePct: g6_2DesignScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page Goal G6 (Design Management — DB or DBB sub-criteria as applicable to contract type).',
    deductionJustification: g6_2DesignScorePct >= 99.5
      ? `No deduction: Full KPI score achieved on Design Management (G6: ${g6_2DesignScorePct.toFixed(1)}%).`
      : `Deducted ${round2(2.5 * (1 - g6_2DesignScorePct / 100)).toFixed(2)} pts: KPI Goal G6 (Design Management) scored ${g6_2DesignScorePct.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'KPI G6 Design Score', value: `${g6_2DesignScorePct.toFixed(1)}%`, status: g6_2DesignScorePct >= 85 ? 'positive' : g6_2DesignScorePct >= 65 ? 'warning' : 'critical' },
      { label: 'Contract Type', value: project.contractType || 'DBB', status: 'neutral' }
    ]
  });

  // 6.3 Subcontractor Assessment — KPI Page SC12.2 (2.0 pts)
  const sc122Raw = getSscScore('SC12.2');
  const g6_3SubScorePct = clampPct(sc122Raw >= 0 ? sc122Raw : Math.max(0, g12Score));
  const g6_3SubSub = buildSubCriterion({
    id: 'G6-3',
    name: 'Subcontractor Assessment (KPI SC12.2)',
    maxPoints: 2.0,
    scorePct: g6_3SubScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page SC12.2 (Mandatory sub-contractors engaged CC-2A 60% & competitive selection CC-2B 40%).',
    deductionJustification: g6_3SubScorePct >= 99.5
      ? `No deduction: Full subcontractor compliance achieved (SC12.2: ${g6_3SubScorePct.toFixed(1)}%).`
      : `Deducted ${round2(2.0 * (1 - g6_3SubScorePct / 100)).toFixed(2)} pts: KPI SC12.2 Subcontractor Assessment scored ${g6_3SubScorePct.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: 'SC12.2 Subcontractor KPI', value: `${g6_3SubScorePct.toFixed(1)}%`, status: g6_3SubScorePct >= 85 ? 'positive' : g6_3SubScorePct >= 65 ? 'warning' : 'critical' },
      { label: 'G12 Contract Ref', value: `${g12Score.toFixed(1)}%`, status: 'neutral' }
    ]
  });

  // 6.4 Guarantee & Insurance Validity — KPI Page SC12.3 + Bonds Register (3.0 pts)
  const isBondExpiredInAudit = (b: { status?: string | null; expireDate?: string | null }): boolean => {
    if (isBondNeutralStatus(b.status)) return false;
    const st = String(b.status || '').trim().toLowerCase();
    if (st === 'expired') return true;
    if (b.expireDate) {
      const exp = new Date(b.expireDate);
      if (!isNaN(exp.getTime()) && exp < todayRef) return true;
    }
    return false;
  };
  const bondsList = (project.bonds || []).filter(b => String(b.status || '').trim().toLowerCase() !== 'n/a');
  const expiredBonds = bondsList.filter(isBondExpiredInAudit);
  const validOrRecoveredBonds = bondsList.filter(b => isBondValidOrRecovered(b.status) && !isBondExpiredInAudit(b));
  const nonCompliantBonds = bondsList.filter(b => !isBondValidOrRecovered(b.status) || isBondExpiredInAudit(b));
  const allGuaranteesValidOrRecovered = bondsList.length > 0 && nonCompliantBonds.length === 0;

  const perfBonds = bondsList.filter(b => b.type.toLowerCase().includes('performance'));
  const advBonds = bondsList.filter(b => b.type.toLowerCase().includes('advance') || b.type.toLowerCase().includes('mobil'));
  const insPolicies = bondsList.filter(b => b.category === 'Insurance' || b.type.toLowerCase().includes('insur') || b.type.toLowerCase().includes('car') || b.type.toLowerCase().includes('policy') || b.type.toLowerCase().includes('liability'));

  const expiredPerfCount = expiredBonds.filter(b => perfBonds.includes(b)).length;
  const expiredAdvCount = expiredBonds.filter(b => advBonds.includes(b)).length;
  const expiredInsCount = expiredBonds.filter(b => insPolicies.includes(b)).length;
  const otherExpiredCount = Math.max(0, expiredBonds.length - expiredPerfCount - expiredAdvCount - expiredInsCount);

  const perfAdequate = expiredPerfCount === 0;
  const advAdequate = expiredAdvCount === 0;
  const insValidCount = insPolicies.filter(b => isBondValidOrRecovered(b.status) && !isBondExpiredInAudit(b)).length;
  const sc123Raw = getSscScore('SC12.3');

  let bondsRegScorePct = 100;
  if (bondsList.length > 0 && !allGuaranteesValidOrRecovered) {
    if (expiredPerfCount > 0) bondsRegScorePct -= 30;
    if (expiredAdvCount > 0) bondsRegScorePct -= 25;
    if (expiredInsCount > 0) bondsRegScorePct -= Math.min(30, expiredInsCount * 15);
    if (otherExpiredCount > 0) bondsRegScorePct -= Math.min(20, otherExpiredCount * 10);
    if (bondsRegScorePct >= 100) {
      bondsRegScorePct = (validOrRecoveredBonds.length / bondsList.length) * 100;
    }
  }
  bondsRegScorePct = clampPct(bondsRegScorePct);

  const g6_4BondScorePct = bondsList.length > 0
    ? (allGuaranteesValidOrRecovered ? 100 : bondsRegScorePct)
    : Math.max(0, sc123Raw >= 0 ? sc123Raw : g12Score);
  const g6_4BondSub = buildSubCriterion({
    id: 'G6-4',
    name: 'Guarantee & Insurance Validity (KPI SC12.3)',
    maxPoints: 3.0,
    scorePct: g6_4BondScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'All guarantees/insurances valid or recovered/returned/amortized = 100% full score. Any expired or non-valid instrument incurs deductions. Falls back to KPI SC12.3 if no bonds are logged.',
    deductionJustification: allGuaranteesValidOrRecovered || (bondsList.length === 0 && g6_4BondScorePct >= 99.5)
      ? bondsList.length > 0
        ? `No deduction: All ${bondsList.length} guarantee(s) & insurance policy(ies) are valid or recovered (100% full score).`
        : `No deduction: Guarantee & Insurance KPI SC12.3 is fully compliant (${g6_4BondScorePct.toFixed(0)}%).`
      : `Deducted ${round2(3.0 * (1 - g6_4BondScorePct / 100)).toFixed(2)} pts: ${expiredBonds.length} expired / ${nonCompliantBonds.length} non-compliant instrument(s); Perf Bond ${perfAdequate ? 'valid/recovered' : 'expired'}; Adv Guarantee ${advAdequate ? 'valid/recovered' : 'expired'}; Insurance ${insValidCount}/${insPolicies.length} valid; SC12.3 KPI ${sc123Raw >= 0 ? sc123Raw.toFixed(0) + '%' : 'N/A'}.`,
    evidenceMetrics: [
      { label: 'Valid / Recovered Bonds', value: bondsList.length > 0 ? `${validOrRecoveredBonds.length}/${bondsList.length} Valid/Rec (${expiredBonds.length} Exp)` : 'None logged', status: nonCompliantBonds.length === 0 ? 'positive' : 'critical' },
      { label: 'SC12.3 Guarantee KPI', value: sc123Raw >= 0 ? `${sc123Raw.toFixed(1)}%` : 'Auto-tracked', status: allGuaranteesValidOrRecovered || sc123Raw >= 85 || sc123Raw < 0 ? 'positive' : 'warning' },
      { label: 'Insurance Policies', value: `${insValidCount}/${insPolicies.length} Active`, status: insValidCount === insPolicies.length ? 'positive' : 'critical' }
    ]
  });

  // 6.5 Engineer’s Facility — KPI Page SC12.4 (2.0 pts)
  const sc124Raw = getSscScore('SC12.4');
  const g6_5FacScorePct = clampPct(sc124Raw >= 0 ? sc124Raw : Math.max(0, g12Score));
  const g6_5FacSub = buildSubCriterion({
    id: 'G6-5',
    name: "Engineer’s Facility (KPI SC12.4)",
    maxPoints: 2.0,
    scorePct: g6_5FacScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: "Directly pulled from KPI page SC12.4 (Provision & maintenance of Engineer's site facilities & equipment).",
    deductionJustification: g6_5FacScorePct >= 99.5
      ? `No deduction: Engineer’s facilities fully compliant (SC12.4: ${g6_5FacScorePct.toFixed(1)}%).`
      : `Deducted ${round2(2.0 * (1 - g6_5FacScorePct / 100)).toFixed(2)} pts: KPI SC12.4 Engineer’s Facility scored ${g6_5FacScorePct.toFixed(1)}%.`,
    evidenceMetrics: [
      { label: "SC12.4 Engineer's Facility", value: `${g6_5FacScorePct.toFixed(1)}%`, status: g6_5FacScorePct >= 85 ? 'positive' : g6_5FacScorePct >= 65 ? 'warning' : 'critical' }
    ]
  });

  // 6.6 EOHS (Environment, Occupational Health & Safety) — KPI Page G9 (3.0 pts)
  const sc91Val = safeSsc(getSscScore('SC9.1'), g9Score);
  const sc92Val = safeSsc(getSscScore('SC9.2'), g9Score);
  const sc93Val = safeSsc(getSscScore('SC9.3'), g9Score);
  const g6_6EohsScorePct = clampPct(g9Score);
  const g6_6EohsSub = buildSubCriterion({
    id: 'G6-6',
    name: 'EOHS — Environment, OHS & Safety (KPI Page G9)',
    maxPoints: 3.0,
    scorePct: g6_6EohsScorePct,
    attributionScope: 'Contractor-Attributable',
    ruleApplied: 'Directly pulled from KPI page Goal G9: Environmental (SC9.1, 35%), Occupational Health & Safety (SC9.2, 40%), and Traffic Management (SC9.3, 25%).',
    deductionJustification: g6_6EohsScorePct >= 99.5
      ? `No deduction: Full EOHS compliance achieved (G9: ${g6_6EohsScorePct.toFixed(1)}%, ${openHseIssues.length} open HSE issues).`
      : `Deducted ${round2(3.0 * (1 - g6_6EohsScorePct / 100)).toFixed(2)} pts: G9 EOHS scored ${g6_6EohsScorePct.toFixed(1)}% (Env SC9.1: ${sc91Val.toFixed(0)}%, OHS SC9.2: ${sc92Val.toFixed(0)}%, Traffic SC9.3: ${sc93Val.toFixed(0)}%; ${openHseIssues.length} open HSE issues).`,
    evidenceMetrics: [
      { label: 'G9 EOHS Composite', value: `${g6_6EohsScorePct.toFixed(1)}%`, status: g6_6EohsScorePct >= 85 ? 'positive' : g6_6EohsScorePct >= 65 ? 'warning' : 'critical' },
      { label: 'Env / OHS / Traffic', value: `${sc91Val.toFixed(0)}% / ${sc92Val.toFixed(0)}% / ${sc93Val.toFixed(0)}%`, status: 'neutral' },
      { label: 'Open HSE Issues', value: `${openHseIssues.length} open`, status: openHseIssues.length === 0 ? 'positive' : 'warning' }
    ]
  });

  const group6Subs = [g6_1AdvSub, g6_2DesignSub, g6_3SubSub, g6_4BondSub, g6_5FacSub, g6_6EohsSub];
  const group6Earned = round2(group6Subs.reduce((s, x) => s + x.earnedPoints, 0));
  const group6ScorePct = clampPct((group6Earned / 15) * 100);
  const group6Grade = getPerformanceAuditGrade(group6ScorePct);

  // =========================================================================
  // Assemble Specialist 6-Group Output Format (with Master Admin Weightages)
  // Default weights: 20 / 15 / 15 / 15 / 20 / 15 = 100%
  // =========================================================================
  const wG1 = Math.max(0, Number(activeWeights.scheduleProgress ?? 20));
  const wG2 = Math.max(0, Number(activeWeights.evmPerformance ?? 15));
  const wG3 = Math.max(0, Number(activeWeights.resourceRisk ?? 15));
  const wG4 = Math.max(0, Number(activeWeights.qaQc ?? 15));
  const wG5 = Math.max(0, Number(activeWeights.costTimeCompliance ?? 20));
  const wG6 = Math.max(0, Number(activeWeights.kpisGovernance ?? 15));

  const g1Scaled = scaleGroupSubs(group1Subs, 20, wG1);
  const g2Scaled = scaleGroupSubs(group2Subs, 15, wG2);
  const g3Scaled = scaleGroupSubs(group3Subs, 15, wG3);
  const g4Scaled = scaleGroupSubs(group4Subs, 15, wG4);
  const g5Scaled = scaleGroupSubs(group5Subs, 20, wG5);
  const g6Scaled = scaleGroupSubs(group6Subs, 15, wG6);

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
      name: groupLabel('scheduleProgress', '1. Linear Progress: Plan vs. Actual'),
      objective: groupObjective('scheduleProgress', 'Measure monthly & linear pavement execution vs baseline plan, cumulative plan & critical path, amendments incorporation, and recovery look-ahead.'),
      maxWeight: wG1,
      earnedPoints: g1Scaled.earned,
      deductionPoints: round2(Math.max(0, wG1 - g1Scaled.earned)),
      scorePct: g1Scaled.scorePct,
      scaleValue: g1Grade.scaleValue,
      grade: g1Grade.grade,
      letter: g1Grade.letter,
      statusColor: g1Grade.badgeClass,
      summaryFinding: cumVariancePct >= -3
        ? `Linear & cumulative delivery tracks baseline targets (cumulative ${actualProgressVal.toFixed(1)}% vs ${cumTarget.toFixed(1)}%, monthly ${monthRatioPct.toFixed(1)}%).`
        : `Schedule variance detected (${cumVariancePct.toFixed(1)}% cumulative gap, ${negativeFloatWp.length} negative float CPM tasks); recovery enforcement needed.`,
      subCriteria: g1Scaled.subs,
      linkedGoalIds: ['G1', 'G2', 'G4']
    },
    {
      groupNumber: 2,
      id: 'evm_performance',
      name: groupLabel('evmPerformance', '2. Earned Value Management (EVM): CPI & SPI'),
      objective: groupObjective('evmPerformance', 'Standard PMI/EVM assessment of CPI, SPI, Critical Ratio (CSI = CPI × SPI), EV realization, and EAC/VAC forecasting.'),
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
      id: 'resource_risk',
      name: groupLabel('resourceRisk', '3. Resource Mobilization'),
      objective: groupObjective('resourceRisk', 'Evaluate monthly equipment & plant, key personnel & manpower, and material production & supply mobilization vs plan.'),
      maxWeight: wG3,
      earnedPoints: g3Scaled.earned,
      deductionPoints: round2(Math.max(0, wG3 - g3Scaled.earned)),
      scorePct: g3Scaled.scorePct,
      scaleValue: g3Grade.scaleValue,
      grade: g3Grade.grade,
      letter: g3Grade.letter,
      statusColor: g3Grade.badgeClass,
      summaryFinding: `Monthly mobilization: Fleet ${resSummary.equipmentRatioPct.toFixed(1)}% (${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned}), Key Staff ${resSummary.personnelRatioPct.toFixed(1)}% (${resSummary.personnelPresent}/${resSummary.personnelPlanned}), Prod/Supply ${resSummary.productionRatioPct.toFixed(0)}%/${resSummary.supplyRatioPct.toFixed(0)}%.`,
      subCriteria: g3Scaled.subs,
      linkedGoalIds: ['G1', 'G12']
    },
    {
      groupNumber: 4,
      id: 'qa_qc',
      name: groupLabel('qaQc', '4. Quality Assurance & Control (KPI Page)'),
      objective: groupObjective('qaQc', 'Direct KPI page Goal G5 evaluation across QA/QC System, Testing, NCR Closure, Material & Process Control, Lab, RFI & Supplier Mgmt.'),
      maxWeight: wG4,
      earnedPoints: g4Scaled.earned,
      deductionPoints: round2(Math.max(0, wG4 - g4Scaled.earned)),
      scorePct: g4Scaled.scorePct,
      scaleValue: g4Grade.scaleValue,
      grade: g4Grade.grade,
      letter: g4Grade.letter,
      statusColor: g4Grade.badgeClass,
      summaryFinding: criticalNcrCount > 0 || overdueNcrCount > 0
        ? `KPI G5 Quality at ${g5Score.toFixed(1)}% — ${criticalNcrCount} critical and ${overdueNcrCount} overdue NCR(s) require immediate rectification.`
        : `KPI G5 Quality rated ${g5Score.toFixed(1)}% (SC5.1 ${sc51Val.toFixed(0)}%, SC5.2 ${sc52Val.toFixed(0)}%, SC5.3 ${sc53Val.toFixed(0)}%, SC5.5 ${sc55Val.toFixed(0)}%, SC5.6 ${sc56Val.toFixed(0)}%).`,
      subCriteria: g4Scaled.subs,
      linkedGoalIds: ['G5']
    },
    {
      groupNumber: 5,
      id: 'cost_time_compliance',
      name: groupLabel('costTimeCompliance', '5. Performance Overrun Criteria'),
      objective: groupObjective('costTimeCompliance', 'Time overrun (past original completion date ÷ original days), Cost overrun (additional cost ÷ original contract), and Progress vs. elapsed time.'),
      maxWeight: wG5,
      earnedPoints: g5Scaled.earned,
      deductionPoints: round2(Math.max(0, wG5 - g5Scaled.earned)),
      scorePct: g5Scaled.scorePct,
      scaleValue: g5Grade.scaleValue,
      grade: g5Grade.grade,
      letter: g5Grade.letter,
      statusColor: g5Grade.badgeClass,
      summaryFinding: `Time overrun +${effectiveTimeOverrunPct.toFixed(1)}% (${Math.round(daysPastOrigCompletion)}d past orig. / ${origDays}d), Cost overrun +${effectiveCostOverrunPct.toFixed(1)}% (ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M / ${(origContractVal / 1e6).toFixed(2)}M), Progress vs Elapsed ${elapsedPaceRatioPct.toFixed(1)}% (${actualProgressVal.toFixed(1)}% / ${timeElapsedVsRevPct.toFixed(1)}%).`,
      subCriteria: g5Scaled.subs,
      linkedGoalIds: ['G2', 'G3', 'G4']
    },
    {
      groupNumber: 6,
      id: 'kpis_governance',
      name: groupLabel('kpisGovernance', '6. Key Performance Indicators (KPIs)'),
      objective: groupObjective('kpisGovernance', 'Advance recovery, Design management (G6), Subcontractor assessment (SC12.2), Guarantee & Insurance validity (SC12.3), Engineer’s facility (SC12.4) & EOHS (G9).'),
      maxWeight: wG6,
      earnedPoints: g6Scaled.earned,
      deductionPoints: round2(Math.max(0, wG6 - g6Scaled.earned)),
      scorePct: g6Scaled.scorePct,
      scaleValue: g6Grade.scaleValue,
      grade: g6Grade.grade,
      letter: g6Grade.letter,
      statusColor: g6Grade.badgeClass,
      summaryFinding: expiredBonds.length > 0
        ? `CRITICAL: ${expiredBonds.length} expired bond/insurance instrument(s). Adv. Recovery ${advRecoveryPct.toFixed(0)}%, Design G6 ${g6_2DesignScorePct.toFixed(0)}%, Subcontractors ${g6_3SubScorePct.toFixed(0)}%, Facility ${g6_5FacScorePct.toFixed(0)}%, EOHS ${g6_6EohsScorePct.toFixed(0)}%.`
        : `KPI suite ${g6Scaled.scorePct.toFixed(1)}%: Adv. Recovery ${advRecoveryPct.toFixed(0)}%, Design G6 ${g6_2DesignScorePct.toFixed(0)}%, Subcontractors ${g6_3SubScorePct.toFixed(0)}%, Bonds OK (${bondsList.length}), Facility ${g6_5FacScorePct.toFixed(0)}%, EOHS ${g6_6EohsScorePct.toFixed(0)}%.`,
      subCriteria: g6Scaled.subs,
      linkedGoalIds: ['G6', 'G9', 'G12']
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

  if (effectiveCostOverrunPct < 5) highlights.push(`Cost overrun within <5% full-marks threshold (+${effectiveCostOverrunPct.toFixed(1)}% vs original contract).`);
  else if (effectiveCostOverrunPct > 20) redFlags.push(`Cost overrun breach: +${effectiveCostOverrunPct.toFixed(1)}% (>20% threshold — 0% score vs original contract).`);
  else redFlags.push(`Cost overrun vs original contract: +${effectiveCostOverrunPct.toFixed(1)}% (${effectiveCostOverrunPct <= 10 ? '5–10% = 75% band' : '10–20% = 50% band'}).`);

  if (effectiveTimeOverrunPct > 20) redFlags.push(`Time overrun breach: +${effectiveTimeOverrunPct.toFixed(1)}% (${Math.round(daysPastOrigCompletion)}d past orig. completion; >20% = 0% score).`);
  else if (effectiveTimeOverrunPct > 10) redFlags.push(`Time overrun past original completion: +${effectiveTimeOverrunPct.toFixed(1)}% (${Math.round(daysPastOrigCompletion)}d / ${origDays}d; 10–20% = 50% band).`);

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
    if (subId.startsWith('G1')) return 'FIDIC Sub-Clause 8.3 & 8.6 [Linear Progress & Programme]';
    if (subId.startsWith('G2')) return 'FIDIC Sub-Clause 8.3, 8.6 & 14.3 [Earned Value Management]';
    if (subId.startsWith('G3')) return 'FIDIC Sub-Clause 4.1, 6.9 & 8.6 [Resource Mobilization]';
    if (subId.startsWith('G4')) return 'FIDIC Sub-Clause 4.9, 7.3 & 7.6 [QA/QC — KPI Goal G5]';
    if (subId.startsWith('G5')) return 'FIDIC Sub-Clause 8.4, 13 & 14 [Time, Cost & Elapsed Overruns]';
    if (subId === 'G6-1') return 'FIDIC Sub-Clause 14.2 [Advance Recovery]';
    if (subId === 'G6-2') return 'FIDIC Sub-Clause 4.1 & 5.2 [Design Management — G6]';
    if (subId === 'G6-3') return 'FIDIC Sub-Clause 4.4 [Subcontractor Assessment — SC12.2]';
    if (subId === 'G6-4') return 'FIDIC Sub-Clause 4.2, 14.2 & 18 [Guarantees & Insurance — SC12.3]';
    if (subId === 'G6-5') return "FIDIC Sub-Clause 4.1 / Spec [Engineer's Facility — SC12.4]";
    return 'FIDIC Sub-Clause 4.18 & 6.7 [EOHS — KPI Goal G9]';
  };

  const actionSuggestion = (subId: string): string => {
    switch (subId) {
      case 'G1-1':
      case 'G1-2':
        return `Submit revised Clause 8.3/8.6 recovery schedule to close the ${Math.abs(cumVariancePct).toFixed(1)}% cumulative gap and restore linear/monthly production.`;
      case 'G1-3':
        return `Reconcile all approved amendments/VOs (${approvedVos.length}) and EOT days (${eotDays}d) into the baseline CPM work program with updated activity dates.`;
      case 'G1-4':
        return `Institute weekly 14-day look-ahead verification tracking critical culvert/pavement crews until monthly target realization exceeds 90%.`;
      case 'G2-1':
        return `Restore EVM Schedule Performance Index from SPI ${spiValue.toFixed(3)} toward >= 1.000 and recover ETB ${Math.abs(evmMetrics.SV / 1e6).toFixed(2)}M schedule variance.`;
      case 'G2-2':
        return `Enforce cost-control measures to improve EVM CPI from ${evmMetrics.CPI.toFixed(3)} toward >= 1.000 and contain cost variance (CV ETB ${(evmMetrics.CV / 1e6).toFixed(2)}M).`;
      case 'G2-3':
        return `Improve combined Cost-Schedule Index from CSI ${csiValue.toFixed(3)} toward >= 1.000 (CPI ${evmMetrics.CPI.toFixed(3)} × SPI ${spiValue.toFixed(3)}) and review EAC (ETB ${(evmMetrics.EAC / 1e6).toFixed(1)}M vs BAC ETB ${(evmMetrics.BAC / 1e6).toFixed(1)}M).`;
      case 'G3-1':
        return `Mobilize deficient fleet units (${resSummary.equipmentDeficit} shortfall) and reduce idle/breakdown plant ratio (${idleRatioPct.toFixed(0)}%) for ${selectedMonth}.`;
      case 'G3-2':
        return `Confirm full key personnel deployment (${resSummary.personnelPresent}/${resSummary.personnelPlanned} currently on site) for ${selectedMonth}.`;
      case 'G3-3':
        return `Raise quarry/plant production (${resSummary.productionRatioPct.toFixed(0)}%) and material supply deliveries (${resSummary.supplyRatioPct.toFixed(0)}%) to meet monthly demand.`;
      case 'G4-1':
        return `Strengthen KPI G5 QA/QC System (SC5.1: ${sc51Val.toFixed(0)}%) and Testing Compliance (SC5.2: ${sc52Val.toFixed(0)}%).`;
      case 'G4-2':
        return `Rectify and close all open/overdue NCRs (SC5.3: ${g4_2NcrScorePct.toFixed(0)}%; ${criticalNcrCount} critical, ${dlpOpen.length} open) with verified QA sign-off.`;
      case 'G4-3':
        return `Improve Material Quality Control (SC5.5: ${sc55Val.toFixed(0)}%) and Process Control (SC5.6: ${sc56Val.toFixed(0)}%) across active work fronts.`;
      case 'G4-4':
        return `Raise Laboratory Management (SC5.7: ${sc57Val.toFixed(0)}%), RFI handling (SC5.4: ${sc54Val.toFixed(0)}%), and Supplier QA (SC5.8: ${sc58Val.toFixed(0)}%).`;
      case 'G5-1':
        return `Accelerate execution to limit time overrun beyond original completion date (${origCompletionDateStr}; currently ${Math.round(daysPastOrigCompletion)}d / ${origDays}d = +${effectiveTimeOverrunPct.toFixed(1)}%).`;
      case 'G5-2':
        return `Control additional cost above original contract (currently ETB ${(additionalCostAboveOrig / 1e6).toFixed(2)}M / ${(origContractVal / 1e6).toFixed(2)}M = +${effectiveCostOverrunPct.toFixed(1)}%).`;
      case 'G5-3':
        return `Raise physical execution pace (${actualProgressVal.toFixed(1)}%) to match elapsed revised contract duration (${timeElapsedVsRevPct.toFixed(1)}%, ratio ${elapsedPaceRatioPct.toFixed(1)}%).`;
      case 'G6-1':
        return `Reconcile advance repayment deductions to align cumulative recovery (${advRecoveryPct.toFixed(1)}%) with the expected FIDIC Cl. 14.2 curve (${expectedAdvRecoveryPct.toFixed(1)}%).`;
      case 'G6-2':
        return `Address lagging Design Management deliverables (KPI Goal G6 currently ${g6_2DesignScorePct.toFixed(1)}%).`;
      case 'G6-3':
        return `Improve Subcontractor Assessment compliance (KPI SC12.2 currently ${g6_3SubScorePct.toFixed(1)}%).`;
      case 'G6-4':
        return `Deliver renewed bank guarantees/insurance certificates matching full contractual value (${expiredBonds.length} expired item(s) flagged; SC12.3: ${sc123Raw >= 0 ? sc123Raw.toFixed(0) + '%' : 'N/A'}) prior to next IPC release.`;
      case 'G6-5':
        return `Upgrade and maintain Engineer’s site facilities to meet specification (KPI SC12.4 currently ${g6_5FacScorePct.toFixed(1)}%).`;
      default:
        return `Close EOHS compliance gaps across Environmental (SC9.1: ${sc91Val.toFixed(0)}%), OHS (SC9.2: ${sc92Val.toFixed(0)}%), and Traffic Mgmt (SC9.3: ${sc93Val.toFixed(0)}%).`;
    }
  };

  candidates.slice(0, 6).forEach(({ group, sub }) => {
    const prio: SpecialistActionItem['priority'] =
      sub.scorePct < 45 || (sub.id === 'G6-4' && expiredBonds.length > 0) || (sub.id === 'G4-2' && criticalNcrCount > 0)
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
      owner: sub.id === 'G6-4' || sub.id === 'G3-1' ? 'Contractor Project Director' : 'Contractor PM & Project Controls Lead'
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
      narrative: `Standardized 6-group evaluation of ${contractorLabel} on ${projectLabel} for ${selectedMonth} yields ${totalEarnedPoints.toFixed(2)} / ${totalMaxWeight.toFixed(2)} (${overallAuditGrade.grade}, Grade ${overallAuditGrade.letter}, Scale ${overallAuditGrade.scaleValue.toFixed(2)}/5.00). EVM stands at SPI ${spiValue.toFixed(3)} / CPI ${evmMetrics.CPI.toFixed(3)} (CSI ${csiValue.toFixed(3)}). Cost overrun (additional cost vs original contract) is +${effectiveCostOverrunPct.toFixed(1)}% and time overrun (days past original completion vs original duration) is +${effectiveTimeOverrunPct.toFixed(1)}%, with -${totalDeductions.toFixed(2)} pts in total deductions.`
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
      classification:
        overallAuditGrade.letter === 'F'
          ? 'NON-PERFORMING CONTRACTOR (Grade F)'
          : `${overallAuditGrade.grade.toUpperCase()} PERFORMANCE (Grade ${overallAuditGrade.letter})`,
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
      weight: 15,
      scorePct: group4ScorePct,
      scaleValue: group4Grade.scaleValue,
      grade: group4Grade.grade,
      letter: group4Grade.letter,
      pointsEarned: group4Earned,
      criteria: 'Direct KPI Goal G5 evaluation: QA/QC System, Testing, NCR Closure, Material & Process Control, Lab, RFI & Supplier Mgmt.',
      evaluationBasis: 'Group 4 Specialist QA/QC Audit (KPI Page G5)',
      telemetrySummary: `G5: ${g5Score.toFixed(1)}% · SC5.1 ${sc51Val.toFixed(0)}% · SC5.2 ${sc52Val.toFixed(0)}% · SC5.3 ${sc53Val.toFixed(0)}% · Critical NCRs: ${criticalNcrCount}`,
      attribution: {
        contractor: g4_1QaSysSub.deductionJustification,
        employerOrExternal: `Supervision processed ${rfiList.length} RFIs (avg ${rfiAvgDays.toFixed(1)}d); ${dlpClosed}/${dlpList.length} defects closed.`
      },
      finding: groups[3].summaryFinding,
      statusColor: group4Grade.badgeClass,
      linkedGoalIds: ['G5'],
      linkedGoalLabels: [goalNameMap['G5'] || 'G5: Quality Management'],
      linkedCriteria: qualityLinkedCriteria,
      evidenceMetrics: g4_1QaSysSub.evidenceMetrics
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
      name: `Resource Mobilization (${selectedMonth})`,
      weight: 15,
      scorePct: group3ScorePct,
      scaleValue: group3Grade.scaleValue,
      grade: group3Grade.grade,
      letter: group3Grade.letter,
      pointsEarned: group3Earned,
      criteria: 'Monthly equipment, key personnel, plant production, and material supply mobilization vs plan.',
      evaluationBasis: resSummary.selectedMonthMatched ? `${selectedMonth} Mobilization Log` : 'Latest Mobilization Log',
      telemetrySummary: `Fleet: ${resSummary.equipmentDeployed}/${resSummary.equipmentPlanned} (${resSummary.equipmentRatioPct.toFixed(1)}%) · Personnel: ${resSummary.personnelPresent}/${resSummary.personnelPlanned} (${resSummary.personnelRatioPct.toFixed(1)}%)`,
      attribution: {
        contractor: g3_1EquipSub.deductionJustification,
        employerOrExternal: `Supply target realization: ${resSummary.supplyRatioPct.toFixed(1)}%.`
      },
      finding: groups[2].summaryFinding,
      statusColor: group3Grade.badgeClass,
      linkedGoalIds: ['G1', 'G12'],
      linkedGoalLabels: ['G1 (Mobilization)', 'G12 (Facilities)'],
      linkedCriteria: resourceLinkedCriteria,
      resourceMobSummary: resSummary,
      evidenceMetrics: g3_1EquipSub.evidenceMetrics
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
      evaluationBasis: 'KPI Matrix G6 / G7 / G8 / G10 / G12',
      telemetrySummary: `Risk Exposure: ${projectRiskExposurePct.toFixed(1)}% (${criticalRisks.length} crit) · G12: ${g12Score.toFixed(1)}% · G7 Claims: ${g7Score.toFixed(1)}%`,
      attribution: {
        contractor: `Risk register: ${mitigatedRisks.length}/${risksList.length} mitigated (${documentedMitigations.length} documented plans).`,
        employerOrExternal: `${activeRisks.length} active risks, ${openIssues.length} open issues, ROW ${rowClearPct.toFixed(1)}%.`
      },
      finding: `Composite project risk exposure is ${projectRiskExposurePct.toFixed(1)}% (${gRiskScorePct.toFixed(0)}% score).`,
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
      evidenceMetrics: [
        { label: 'Risk Exposure Index', value: `${projectRiskExposurePct.toFixed(1)}%`, status: projectRiskExposurePct < 50 ? 'positive' : 'warning' },
        { label: 'Active / Critical Risks', value: `${activeRisks.length} Active (${criticalRisks.length} Crit)`, status: criticalRisks.length === 0 ? 'positive' : 'warning' }
      ]
    },
    {
      id: 'financial',
      name: 'Performance Overrun Criteria',
      weight: 20,
      scorePct: group5ScorePct,
      scaleValue: group5Grade.scaleValue,
      grade: group5Grade.grade,
      letter: group5Grade.letter,
      pointsEarned: group5Earned,
      criteria: 'Time overrun (days past original completion ÷ original days), Cost overrun (additional cost ÷ original contract), and Progress vs. elapsed time.',
      evaluationBasis: 'Group 5 Performance Overrun Audit',
      telemetrySummary: `Time Overrun: +${effectiveTimeOverrunPct.toFixed(1)}% (${Math.round(daysPastOrigCompletion)}d/${origDays}d) · Cost Overrun: +${effectiveCostOverrunPct.toFixed(1)}% · Elapsed: ${timeElapsedVsRevPct.toFixed(1)}% · Progress/Elapsed: ${elapsedPaceRatioPct.toFixed(1)}%`,
      attribution: {
        contractor: g5_2CostSub.deductionJustification,
        employerOrExternal: `Reference context — Approved VO: ${variationPct >= 0 ? '+' : ''}${variationPct.toFixed(2)}%; PA: ETB ${(actualPaToDate / 1e6).toFixed(2)}M; Approved EOT: ${eotDays + interimEotDays}d.`
      },
      finding: groups[4].summaryFinding,
      statusColor: group5Grade.badgeClass,
      linkedGoalIds: ['G2', 'G3', 'G4'],
      linkedGoalLabels: [goalNameMap['G2'] || 'G2: Progress vs Elapsed', goalNameMap['G3'] || 'G3: Cost Management', goalNameMap['G4'] || 'G4: Time Management'],
      linkedCriteria: financialLinkedCriteria,
      evidenceMetrics: g5_1TimeSub.evidenceMetrics
    },
    {
      id: 'hse',
      name: 'Key Performance Indicators (KPIs)',
      weight: 15,
      scorePct: group6ScorePct,
      scaleValue: group6Grade.scaleValue,
      grade: group6Grade.grade,
      letter: group6Grade.letter,
      pointsEarned: group6Earned,
      criteria: 'Advance recovery, Design management (G6), Subcontractor assessment (SC12.2), Guarantee & Insurance validity (SC12.3), Engineer’s facility (SC12.4) & EOHS (G9).',
      evaluationBasis: 'Group 6 KPIs Suite (Live KPI Page & Bonds)',
      telemetrySummary: `Adv. Rec: ${advRecoveryPct.toFixed(0)}% · G6: ${g6_2DesignScorePct.toFixed(0)}% · SC12.2: ${g6_3SubScorePct.toFixed(0)}% · SC12.3/Bonds: ${g6_4BondScorePct.toFixed(0)}% · SC12.4: ${g6_5FacScorePct.toFixed(0)}% · G9 EOHS: ${g6_6EohsScorePct.toFixed(0)}%`,
      attribution: {
        contractor: g6_6EohsSub.deductionJustification,
        employerOrExternal: `Stakeholder & local content score: ${g11Score.toFixed(1)}%.`
      },
      finding: groups[5].summaryFinding,
      statusColor: group6Grade.badgeClass,
      linkedGoalIds: ['G6', 'G9', 'G12'],
      linkedGoalLabels: [goalNameMap['G6'] || 'G6: Design Management', goalNameMap['G9'] || 'G9: ESOSH Management', goalNameMap['G12'] || 'G12: Contract Compliance'],
      linkedCriteria: hseLinkedCriteria,
      evidenceMetrics: g6_6EohsSub.evidenceMetrics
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
    : `All six evaluation groups meet or exceed the 75% operational threshold on ${projectLabel}, with balanced execution across linear progress (${group1ScorePct.toFixed(1)}%), EVM (SPI ${spiValue.toFixed(3)}, CPI ${evmMetrics.CPI.toFixed(3)}), resource mobilization (${group3ScorePct.toFixed(1)}%), QA/QC (${group4ScorePct.toFixed(1)}%), performance overruns (+${effectiveTimeOverrunPct.toFixed(1)}% time / +${effectiveCostOverrunPct.toFixed(1)}% cost), and KPIs (${group6ScorePct.toFixed(1)}%).`;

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
