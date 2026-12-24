import { 
  Project, 
  MonthlyProgress, 
  SeriesItem, 
  WorkProgramActivity, 
  RowMetric, 
  KpiAllocatedItem, 
  LinearData, 
  LinearPlanData, 
  RiskItem, 
  DailyActivityRecord, 
  SupervisionConsultantInfo, 
  MonthlyGradingRecord, 
  isProjectClosed 
} from '../types';
import { parseLocalDate, getRevisedCompletionDate } from '../lib/dateUtils';
import { calculateProjectEvm } from '../lib/evmCalculations';
import { getProjectConsultantEvaluation, evaluateQualitativeGrade, DEFAULT_GRADE_THRESHOLDS } from './consultantEvaluationMatrix';
import { calculateProgressKpiScores } from '../lib/kpiProgressCalculator';
import { isRfiRecord, deduplicateSubmittals, isSubmittalApproved, isSubmittalRejected } from '../lib/submittalHelpers';
import { getEffectiveRowEvaluation } from '../lib/rowUtils';

export function getContractorEvalGradeFromScore(scorePct: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(scorePct) ? scorePct : 0));
  if (clamped >= 90) return 'A';
  if (clamped >= 75) return 'B';
  if (clamped >= 60) return 'C';
  if (clamped >= 45) return 'D';
  return 'F';
}

export function getContractorEvalStandingFromScore(scorePct: number): string {
  const g = getContractorEvalGradeFromScore(scorePct);
  if (g === 'A') return 'Excellent — Exceeds Contractual Requirements';
  if (g === 'B') return 'Good — Consistently Meets Contractual Standards';
  if (g === 'C') return 'Satisfactory — Meets Minimum Requirements';
  if (g === 'D') return 'Marginal — Recurring Deficiencies / Lag';
  return 'Unsatisfactory — Major Contractual / Schedule Deficit';
}

export function getConsultantEvalGradeFromScore(
  scorePct: number,
  customThresholds = DEFAULT_GRADE_THRESHOLDS
): { grade: string; standing: string } {
  const matched = evaluateQualitativeGrade(
    Math.max(0, Math.min(100, Number.isFinite(scorePct) ? scorePct : 0)),
    customThresholds && customThresholds.length > 0 ? customThresholds : DEFAULT_GRADE_THRESHOLDS
  );
  return {
    grade: matched.grade.replace('Grade ', '').trim(),
    standing: matched.standing
  };
}

export const MILLION = 1_000_000;

export const defaultDailyActivities = (): DailyActivityRecord[] => [
  {
    id: 'act_1',
    date: '2026-05-18',
    shift: 'Day Shift (Standard)',
    activityType: '5', // Embankment Construction
    activityName: 'Subgrade Compaction & In-situ Density Testing (Layer 2)',
    description: 'Spreading, watering, and heavy vibratory compaction of selected granular fill for subgrade layer 2.',
    startStationKm: '14+200',
    endStationKm: '14+800',
    side: 'BHS',
    quantityExecuted: 600,
    layerProgress: 2,
    metricM3: 1420.0,
    qcStatus: 'Approved / Passed Inspection',
    inspectorName: 'Eng. Solomon Haile',
    wirReference: 'WIR-2026-042',
    weatherCondition: 'Sunny / Dry',
    workingHours: 8.5,
    equipmentList: [
      { id: 'eq_1', name: 'Motor Grader (Cat 140K)', count: 2, status: 'Operating' },
      { id: 'eq_2', name: 'Vibratory Single Drum Roller 15T', count: 2, status: 'Operating' },
      { id: 'eq_3', name: 'Water Bowser 18,000L', count: 2, status: 'Operating' },
      { id: 'eq_4', name: 'Dump Truck 20m³', count: 6, status: 'Operating' }
    ],
    laborSummary: [
      { category: 'Project Manager / Engineers', count: 2 },
      { category: 'Site Foremen / Supervisors', count: 2 },
      { category: 'Heavy Equipment Operators', count: 12 },
      { category: 'Skilled Labor / Masons', count: 4 },
      { category: 'Unskilled Labor / Flagmen', count: 8 }
    ],
    remarks: 'Field density test passed with 96.5% MDD.',
    recordedBy: 'Site Quality Team',
    createdAt: '2026-05-18T16:00:00.000Z'
  },
  {
    id: 'act_2',
    date: '2026-05-18',
    shift: 'Day Shift (Standard)',
    activityType: '14', // RCP Construction
    activityName: 'Cast-in-place Reinforced Concrete Pipe Culvert Ø1200mm',
    description: 'Invert concrete blinding and bedding casting.',
    pipeLocation: '16+350',
    pipeExcavationPct: 100,
    pipeMasonryPct: 40,
    pipeDailyProgressPct: 15,
    startStationKm: '16+350',
    side: 'LHS',
    qcStatus: 'Approved / Passed Inspection',
    inspectorName: 'Eng. Abebe Tsegaye',
    wirReference: 'WIR-2026-043',
    weatherCondition: 'Sunny / Dry',
    workingHours: 8.0,
    equipmentList: [
      { id: 'eq_5', name: 'Mobile Crane 25T', count: 1, status: 'Operating' },
      { id: 'eq_6', name: 'Transit Concrete Mixer 6m³', count: 2, status: 'Operating' }
    ],
    laborSummary: [
      { category: 'Project Manager / Engineers', count: 1 },
      { category: 'Skilled Labor / Masons', count: 6 }
    ],
    remarks: 'Outfall channel lined with riprap.',
    recordedBy: 'Site Structures Engineer',
    createdAt: '2026-05-18T16:30:00.000Z'
  },
  {
    id: 'act_3',
    date: '2026-05-19',
    shift: 'Day Shift (Standard)',
    activityType: '9', // Base Course
    activityName: 'Crushed Stone Base Course (CSB 0/37.5) Laying & Compaction',
    description: 'Hauling, dumping with mechanical aggregate spreader.',
    startStationKm: '11+000',
    endStationKm: '11+650',
    side: 'LHS',
    metricM: 650,
    metricM3: 487.5,
    qcStatus: 'Pending',
    inspectorName: 'Eng. Solomon Haile',
    wirReference: 'WIR-2026-045',
    weatherCondition: 'Partly Cloudy',
    workingHours: 8.0,
    equipmentList: [
      { id: 'eq_8', name: 'Asphalt/Base Aggregate Paver', count: 1, status: 'Operating' },
      { id: 'eq_9', name: 'Heavy Tandem Roller 12T', count: 2, status: 'Operating' }
    ],
    laborSummary: [
      { category: 'Project Manager / Engineers', count: 2 },
      { category: 'Heavy Equipment Operators', count: 12 }
    ],
    remarks: 'LHS completed.',
    recordedBy: 'Pavement Supervisor',
    createdAt: '2026-05-19T17:00:00.000Z'
  }
];

export const defaultRoadRisks = (): RiskItem[] => [
  {
    id: 'risk_1',
    category: 'Right of Way',
    description: 'Delays in clearing electric poles, water mains, and high compensation demands stalling excavation in specific KM sections.',
    probability: 4,
    impact: 5,
    mitigation: 'Proactive liaison with regional utility departments (EEU, Tele) and pre-disbursed compensation funds.',
    mitigationAction: 'Initiate contact with EEU and Ethio Telecom representatives for relocations.',
    status: 'Active'
  },
  {
    id: 'risk_2',
    category: 'Environmental',
    description: 'Heavy seasonal rain causing landslides or washout of completed subgrade and earthworks on hilly road terrains.',
    probability: 3,
    impact: 4,
    mitigation: 'Early completion of masonry retaining walls, proper cross-drainage culverts, and suspension of wet earthworks during peak rainfall.',
    mitigationAction: 'Pre-order gabion wires and mobilize stone masonry teams to vulnerable locations.',
    status: 'Active'
  },
  {
    id: 'risk_3',
    category: 'Materials',
    description: 'Aggregate base course / rock aggregate supply shortfalls due to local community quarry disputes or crusher breakdowns.',
    probability: 3,
    impact: 3,
    mitigation: 'Establish a secondary quarry crushing site, contract external aggregate suppliers, and secure regional community agreements early.',
    mitigationAction: 'Draft alternative supplier agreement and coordinate community leader meetings.',
    status: 'Active'
  },
  {
    id: 'risk_4',
    category: 'Technical',
    description: 'Subgrade soil inconsistencies (expansive Black Cotton Soil) requiring larger-than-planned sub-excavation depth & capping replacement.',
    probability: 4,
    impact: 3,
    mitigation: 'Thorough laboratory testing of borrow areas, replacement with high-quality granular capping, or lime/cement stabilization.',
    mitigationAction: 'Authorize cement stabilization test mix and procure lime additives.',
    status: 'Mitigated'
  },
  {
    id: 'risk_5',
    category: 'Logistics',
    description: 'Contractor machinery deficit, specifically severe shortages of active asphalt concrete pavers and functional motor graders.',
    probability: 2,
    impact: 4,
    mitigation: 'Enforce equipment mobilisation schedules under FIDIC Sub-clause 4.17 and establish partner repair workshops in neighboring hubs.',
    mitigationAction: 'Issue 14-day notice under Sub-clause 15.1 if equipment is not mobilized.',
    status: 'Active'
  },
  {
    id: 'risk_6',
    category: 'Financial',
    description: 'Rapid fuel price inflation and exchange rate fluctuations impacting import of bitumen and specialized spare parts.',
    probability: 5,
    impact: 4,
    mitigation: 'Process regular price adjustment certificates under Sub-clause 13.8 and request early forex priority allocation.',
    mitigationAction: 'Incorporate latest indices into IPC-14 calculations for review.',
    status: 'Active'
  }
];

export function parseStation(s: string): number {
  if (!s) return 0;
  const m = s.match(/(?:Km\s*)?(\d+)\+(\d+)/i);
  if (m) return parseInt(m[1], 10) + parseInt(m[2], 10) / 1000;
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  return isNaN(num) ? 0 : num;
}

const baseRows = [
  { no: 1, from: 'Km 00+000', to: 'Km 01+000' },
  { no: 2, from: 'Km 02+000', to: 'Km 03+000' },
  { no: 3, from: 'Km 04+000', to: 'Km 05+000' },
  { no: 4, from: 'Km 05+000', to: 'Km 06+000' },
  { no: 5, from: 'Km 06+300', to: 'Km 07+300' },
  { no: 6, from: 'Km 07+600', to: 'Km 08+600' },
  { no: 7, from: 'Km 08+900', to: 'Km 09+900' },
  { no: 8, from: 'Km 10+200', to: 'Km 11+200' },
  { no: 9, from: 'Km 11+500', to: 'Km 12+500' },
  { no: 10, from: 'Km 12+800', to: 'Km 13+800' },
  { no: 11, from: 'Km 14+100', to: 'Km 15+100' },
  { no: 12, from: 'Km 15+400', to: 'Km 16+400' },
  { no: 13, from: 'Km 16+700', to: 'Km 17+700' },
  { no: 14, from: 'Km 18+000', to: 'Km 19+000' },
  { no: 15, from: 'Km 19+300', to: 'Km 20+300' },
  { no: 16, from: 'Km 20+600', to: 'Km 21+600' },
  { no: 17, from: 'Km 21+900', to: 'Km 22+900' }
];

const cappingOverrides: Record<number, [string, string]> = {
  8: ['Km 10+293', 'Km 11+293'],
  9: ['Km 11+625', 'Km 12+625'],
  10: ['Km 12+956', 'Km 13+956'],
  11: ['Km 14+288', 'Km 15+288'],
  12: ['Km 15+619', 'Km 16+619'],
  13: ['Km 16+950', 'Km 17+950'],
  14: ['Km 18+282', 'Km 19+282'],
  15: ['Km 19+613', 'Km 20+613'],
  16: ['Km 20+945', 'Km 21+945'],
  17: ['Km 22+276', 'Km 23+276']
};

export function generateLinearData(): LinearData {
  const o: Partial<LinearData> = {};
  (['subgrade', 'capping', 'subbase', 'basecourse', 'asphalt'] as const).forEach(s => {
    o[s] = baseRows.map(r => {
      let f = r.from;
      let t = r.to;
      if (s === 'capping' && cappingOverrides[r.no]) {
        f = cappingOverrides[r.no][0];
        t = cappingOverrides[r.no][1];
      }
      return {
        no: r.no,
        from: f,
        to: t,
        exec: parseStation(t) - parseStation(f)
      };
    });
  });
  return o as LinearData;
}

const baseSpurRows = [
  { no: 1, from: 'Km 00+000', to: 'Km 01+200' },
  { no: 2, from: 'Km 01+200', to: 'Km 02+500' },
  { no: 3, from: 'Km 02+800', to: 'Km 04+000' },
  { no: 4, from: 'Km 04+200', to: 'Km 05+500' },
  { no: 5, from: 'Km 05+800', to: 'Km 07+200' },
  { no: 6, from: 'Km 07+500', to: 'Km 08+800' }
];

export function generateSpurLinearData(): LinearData {
  const o: Partial<LinearData> = {};
  (['subgrade', 'capping', 'subbase', 'basecourse', 'asphalt'] as const).forEach(s => {
    o[s] = baseSpurRows.map(r => {
      return {
        no: r.no,
        from: r.from,
        to: r.to,
        exec: parseStation(r.to) - parseStation(r.from)
      };
    });
  });
  return o as LinearData;
}

export function generateEmptyLinearData(): LinearData {
  return {
    subgrade: [],
    capping: [],
    subbase: [],
    basecourse: [],
    asphalt: []
  };
}

export function generateLinearPlanData(): LinearPlanData {
  return {
    baselineName: 'Approved Master Baseline Work Program Rev.02',
    baselineDate: '2024-01-15',
    subgrade: { plannedKm: 28.5, fromStation: 'Km 00+000', toStation: 'Km 28+500', notes: 'Cut & embankment filling approved' },
    capping: { plannedKm: 25.0, fromStation: 'Km 00+000', toStation: 'Km 25+000', notes: 'Selected material capping layer' },
    subbase: { plannedKm: 22.0, fromStation: 'Km 00+000', toStation: 'Km 22+000', notes: 'Crushed stone subbase layer' },
    basecourse: { plannedKm: 19.5, fromStation: 'Km 00+000', toStation: 'Km 19+500', notes: 'Dense graded crushed aggregate base' },
    asphalt: { plannedKm: 17.0, fromStation: 'Km 00+000', toStation: 'Km 17+000', notes: 'Wearing course AC 50mm' },
    auditorNotes: 'Contractor physical linear works baseline under FIDIC Clause 8.3 approved program.',
    auditDirective: 'Accelerate asphalt paving shift to maintain Clause 8.6 compliance and prevent downstream bottleneck.'
  };
}

export function generateSpurLinearPlanData(): LinearPlanData {
  return {
    baselineName: 'Spur Road Approved Alignment Program',
    baselineDate: '2024-01-15',
    subgrade: { plannedKm: 7.2, fromStation: 'Km 00+000', toStation: 'Km 07+200', notes: 'Earthwork on spur link road' },
    capping: { plannedKm: 6.5, fromStation: 'Km 00+000', toStation: 'Km 06+500', notes: 'Capping placement' },
    subbase: { plannedKm: 5.8, fromStation: 'Km 00+000', toStation: 'Km 05+800', notes: 'Subbase stabilization' },
    basecourse: { plannedKm: 5.0, fromStation: 'Km 00+000', toStation: 'Km 05+000', notes: 'Basecourse compaction' },
    asphalt: { plannedKm: 4.2, fromStation: 'Km 00+000', toStation: 'Km 04+200', notes: 'Binder & surface wearing course' },
    auditorNotes: 'Spur road linear progress tracking against 8.8 Km target.',
    auditDirective: 'Maintain current subbase and basecourse lead distance ahead of asphalt paver.'
  };
}

export function defaultZeroRowMetrics(): RowMetric[] {
  return [
    { name: 'Project Length', value: 0, unit: 'Km' },
    { name: 'ROW Request By Contractor', value: 0, unit: 'Km' },
    { name: 'Properties identified, measured, evaluated', value: 0, unit: 'Km' },
    { name: 'Document Sent ERA for Compensation', value: 0, unit: 'Km' },
    { name: 'ROW Obstruction free Section', value: 0, unit: 'Km' },
    { name: 'Compensation Paid by ERA', value: 0, unit: 'Km' },
    { name: 'Unpaid Section', value: 0, unit: 'Km' },
    { name: 'Material Source Requested (No)', value: 0, unit: 'No.' },
    { name: 'Material Source Handedover (No)', value: 0, unit: 'No.' },
    { name: 'Electric Pole Removal Requested (No)', value: 0, unit: 'No.' },
    { name: 'Electric Pole Removal Handedover (No)', value: 0, unit: 'No.' }
  ];
}

export function getDefaultMonthly(): MonthlyProgress[] {
  return [
    { month: 'Dec-20', originalPlan: 0, revisedPlan: 0, actual: 0 },
    { month: 'Jan-21', originalPlan: 1, revisedPlan: 1, actual: 1 },
    { month: 'Feb-21', originalPlan: 4, revisedPlan: 3, actual: 3 },
    { month: 'Mar-21', originalPlan: 7, revisedPlan: 5, actual: 5 },
    { month: 'Apr-21', originalPlan: 11, revisedPlan: 6, actual: 6 },
    { month: 'May-21', originalPlan: 15, revisedPlan: 8, actual: 8 },
    { month: 'Jun-21', originalPlan: 18, revisedPlan: 10, actual: 10 },
    { month: 'Jul-21', originalPlan: 21, revisedPlan: 11, actual: 11 },
    { month: 'Aug-21', originalPlan: 24, revisedPlan: 13, actual: 13 },
    { month: 'Sep-21', originalPlan: 27, revisedPlan: 14, actual: 14 },
    { month: 'Oct-21', originalPlan: 30, revisedPlan: 16, actual: 16 },
    { month: 'Nov-21', originalPlan: 33, revisedPlan: 18, actual: 18 },
    { month: 'Dec-21', originalPlan: 37, revisedPlan: 19, actual: 19 },
    { month: 'Jan-22', originalPlan: 40, revisedPlan: 21, actual: 21 },
    { month: 'Feb-22', originalPlan: 43, revisedPlan: 23, actual: 23 },
    { month: 'Mar-22', originalPlan: 46, revisedPlan: 24, actual: 24 },
    { month: 'Apr-22', originalPlan: 49, revisedPlan: 26, actual: 26 },
    { month: 'May-22', originalPlan: 53, revisedPlan: 27, actual: 27 },
    { month: 'Jun-22', originalPlan: 56, revisedPlan: 29, actual: 29 },
    { month: 'Jul-22', originalPlan: 59, revisedPlan: 31, actual: 31 },
    { month: 'Aug-22', originalPlan: 62, revisedPlan: 32, actual: 32 },
    { month: 'Sep-22', originalPlan: 65, revisedPlan: 34, actual: 34 },
    { month: 'Oct-22', originalPlan: 68, revisedPlan: 36, actual: 36 },
    { month: 'Nov-22', originalPlan: 72, revisedPlan: 37, actual: 37 },
    { month: 'Dec-22', originalPlan: 75, revisedPlan: 39, actual: 39 },
    { month: 'Jan-23', originalPlan: 78, revisedPlan: 40, actual: 40 },
    { month: 'Feb-23', originalPlan: 81, revisedPlan: 42, actual: 42 },
    { month: 'Mar-23', originalPlan: 82, revisedPlan: 44, actual: 44 },
    { month: 'Apr-23', originalPlan: 85, revisedPlan: 45, actual: 45 },
    { month: 'May-23', originalPlan: 87, revisedPlan: 47, actual: 47 },
    { month: 'Jun-23', originalPlan: 89, revisedPlan: 49, actual: 49 },
    { month: 'Jul-23', originalPlan: 90, revisedPlan: 50, actual: 50 },
    { month: 'Aug-23', originalPlan: 92, revisedPlan: 52, actual: 52 },
    { month: 'Sep-23', originalPlan: 94, revisedPlan: 54, actual: 54 },
    { month: 'Oct-23', originalPlan: 96, revisedPlan: 55, actual: 55 },
    { month: 'Nov-23', originalPlan: 98, revisedPlan: 57, actual: 57 },
    { month: 'Dec-23', originalPlan: 100, revisedPlan: 58, actual: 58 },
    { month: 'Jan-24', revisedPlan: 60, actual: 60 },
    { month: 'Feb-24', revisedPlan: 62, actual: 62 },
    { month: 'Mar-24', revisedPlan: 63, actual: 63 },
    { month: 'Apr-24', revisedPlan: 65, actual: 65 },
    { month: 'May-24', revisedPlan: 67, actual: 67 },
    { month: 'Jun-24', revisedPlan: 68, actual: 68 },
    { month: 'Jul-24', revisedPlan: 70, actual: 70 },
    { month: 'Aug-24', revisedPlan: 71, actual: 71 },
    { month: 'Sep-24', revisedPlan: 73, actual: 73 },
    { month: 'Oct-24', revisedPlan: 75, actual: 75 },
    { month: 'Nov-24', revisedPlan: 76, actual: 76 },
    { month: 'Dec-24', revisedPlan: 78, actual: 78 },
    { month: 'Jan-25', revisedPlan: 80 },
    { month: 'Feb-25', revisedPlan: 81 },
    { month: 'Mar-25', revisedPlan: 83 },
    { month: 'Apr-25', revisedPlan: 84 },
    { month: 'May-25', revisedPlan: 86 },
    { month: 'Jun-25', revisedPlan: 88 },
    { month: 'Jul-25', revisedPlan: 89 },
    { month: 'Aug-25', revisedPlan: 91 },
    { month: 'Sep-25', revisedPlan: 93 },
    { month: 'Oct-25', revisedPlan: 94 },
    { month: 'Nov-25', revisedPlan: 96 },
    { month: 'Dec-25', revisedPlan: 97 },
    { month: 'Jan-26', revisedPlan: 99 },
    { month: 'Feb-26', revisedPlan: 100 }
  ];
}

export function defaultDBBSeries(): SeriesItem[] {
  return [
    { code: '1000', desc: 'General', contractAmt: 32596000, execAmt: 32596000, progress: 100 },
    { code: '2000', desc: 'Site Clearance', contractAmt: 7962170, execAmt: 7962170, progress: 100 },
    { code: '3000', desc: 'Drainage', contractAmt: 225245939, execAmt: 25245939, progress: 11.21 },
    { code: '4000', desc: 'Earthworks', contractAmt: 319271263.50, execAmt: 19271263.50, progress: 6.04 },
    { code: '5100', desc: 'Sub-Base', contractAmt: 50723008, execAmt: 50723008, progress: 100 },
    { code: '5200', desc: 'Base Course', contractAmt: 86164750, execAmt: 6164750, progress: 7.15 },
    { code: '6000', desc: 'Bituminous Surfacing', contractAmt: 227154439.60, execAmt: 27154439.60, progress: 11.95 },
    { code: '8000', desc: 'Structures', contractAmt: 224796544, execAmt: 24796544, progress: 11.03 },
    { code: '9000', desc: 'Ancillary Works', contractAmt: 43290880, execAmt: 43290880, progress: 100 },
    { code: '11000', desc: 'Day Works', contractAmt: 13212925.17, execAmt: 13212925.17, progress: 100 }
  ];
}

export function defaultDBSeries(): SeriesItem[] {
  return [
    { code: '1', desc: 'Survey, Investigation and Design', contractAmt: 29920659.92, execAmt: 29920659.92, progress: 100, contractPct: 2.0 },
    { code: '2', desc: "Employer's Representative Facilities", contractAmt: 104722309.72, execAmt: 104722309.72, progress: 100, contractPct: 7.0 },
    { code: '3', desc: 'Detour and Traffic Management Plan', contractAmt: 44880989.88, execAmt: 44880989.88, progress: 100, contractPct: 3.0 },
    { code: '4', desc: 'Site Clearance and Earth Work', contractAmt: 299206599.20, execAmt: 299206599.20, progress: 100, contractPct: 20.0 },
    { code: '5', desc: 'Sub-Base', contractAmt: 74801649.80, execAmt: 74801649.80, progress: 100, contractPct: 5.0 },
    { code: '6', desc: 'Road Base', contractAmt: 119682639.68, execAmt: 119682639.68, progress: 100, contractPct: 8.0 },
    { code: '7', desc: 'Bituminous Surface', contractAmt: 359047919.04, execAmt: 359047919.04, progress: 100, contractPct: 24.0 },
    { code: '8', desc: 'Bridge/Culvert/Drainage and Protection Work', contractAmt: 403928908.92, execAmt: 403928908.92, progress: 100, contractPct: 27.0 },
    { code: '9', desc: 'Road Furniture and Environmental Works', contractAmt: 59841319.84, execAmt: 59841319.84, progress: 100, contractPct: 4.0 }
  ];
}

export function defaultWorkProgram(): WorkProgramActivity[] {
  return [
    { id: 'A', name: 'Mobilization', duration: 30, predecessors: '', lag: 0, depType: 'FS', start: '', finish: '', float: 0, critical: true },
    { id: 'B', name: 'Site Clearance', duration: 45, predecessors: 'A', lag: 0, depType: 'FS', start: '', finish: '', float: 0, critical: true },
    { id: 'C', name: 'Earthworks', duration: 180, predecessors: 'B', lag: 5, depType: 'FS', start: '', finish: '', float: 0, critical: true },
    { id: 'D', name: 'Drainage Structures', duration: 120, predecessors: 'B', lag: 10, depType: 'SS', start: '', finish: '', float: 30, critical: false },
    { id: 'E', name: 'Sub-Base', duration: 60, predecessors: 'C', lag: 0, depType: 'FS', start: '', finish: '', float: 0, critical: true },
    { id: 'F', name: 'Base Course', duration: 60, predecessors: 'E', lag: 0, depType: 'FS', start: '', finish: '', float: 0, critical: true },
    { id: 'G', name: 'Asphalt Paving', duration: 90, predecessors: 'F', lag: 0, depType: 'FF', start: '', finish: '', float: 0, critical: true },
    { id: 'H', name: 'Road Furniture', duration: 30, predecessors: 'G', lag: 2, depType: 'FS', start: '', finish: '', float: 0, critical: true },
  ];
}

export const DEFAULT_RISK_EVALUATION_WEIGHTS: Record<string, number> = {
  'SC8.1': 25,
  'SC8.2': 25,
  'SC8.3': 25,
  'SC8.4': 25
};

export const RISK_EVALUATION_WEIGHTS_STORAGE_KEY = 'era_risk_evaluation_weights_v1';

export function normalizeRiskEvaluationWeights(raw?: Record<string, number> | null): Record<string, number> {
  const result: Record<string, number> = { ...DEFAULT_RISK_EVALUATION_WEIGHTS };
  if (!raw || typeof raw !== 'object') return result;

  const candidateKeys = Array.from(new Set([...Object.keys(DEFAULT_RISK_EVALUATION_WEIGHTS), ...Object.keys(raw)]));
  let hasValidPositive = false;
  const parsed: Record<string, number> = {};

  candidateKeys.forEach(key => {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      parsed[key] = Number(val.toFixed(2));
      if (val > 0) hasValidPositive = true;
    } else if (DEFAULT_RISK_EVALUATION_WEIGHTS[key] !== undefined) {
      parsed[key] = DEFAULT_RISK_EVALUATION_WEIGHTS[key];
    }
  });

  if (!hasValidPositive) return result;
  return parsed;
}

let activeStandardRiskEvaluationWeights: Record<string, number> = (() => {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      const saved = window.localStorage.getItem(RISK_EVALUATION_WEIGHTS_STORAGE_KEY);
      if (saved) {
        return normalizeRiskEvaluationWeights(JSON.parse(saved));
      }
    }
  } catch {}
  return { ...DEFAULT_RISK_EVALUATION_WEIGHTS };
})();

export function getStandardRiskEvaluationWeights(): Record<string, number> {
  return { ...activeStandardRiskEvaluationWeights };
}

export function setStandardRiskEvaluationWeights(
  weights?: Record<string, number> | null,
  persistToStorage: boolean = true
): Record<string, number> {
  const normalized = normalizeRiskEvaluationWeights(weights);
  activeStandardRiskEvaluationWeights = normalized;
  if (persistToStorage) {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        window.localStorage.setItem(RISK_EVALUATION_WEIGHTS_STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch {}
  }
  return { ...normalized };
}

export function buildKpiHierarchy(ct: 'DB' | 'DBB' | string, project?: Project) {
  const goals = [
    { id: 'G1', name: 'Physical Progress', wt: 100, sscs: [
        { id: 'SC1.1', name: 'Monthly Progress', wt: 25, items: [
            { id: 'PP-1', desc: 'Planned vs actual physical completion', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC1.2', name: 'Milestone Achievement', wt: 55, items: [
            { id: 'MS-1', desc: 'Mobilization (initial period)', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-2', desc: "Contractor's Key Personnel Assignment", unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-3', desc: 'Provision of Engineer/Contractor Facility', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-4', desc: 'Mobilization of Major Equipment', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-5', desc: 'Submission of Design Review Document (DB)', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-6', desc: 'Possession of Camp Site', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-7', desc: 'Completion of Foundation Investigation', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-8', desc: 'Approval of Design Review Document', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-9', desc: 'Approval of Design', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-10', desc: 'Identification of Source Material', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-11', desc: 'Commencement of Permanent Work', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-12', desc: 'Crusher Plant Installation', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-13', desc: 'Asphalt Plant Installation', unit: '0/1', wt: 4.31, max: 1, type: 'yn' },
            { id: 'MS-14', desc: 'Crushing Achievement', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-15', desc: 'Earthwork Completion', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-16', desc: 'Drainage Works Completion', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-17', desc: 'Sub-base Completion', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-18', desc: 'Base Course Completion', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-19', desc: 'Handover of Site/Section', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-20', desc: 'Road Marking, Signs, Furniture', unit: '0/1', wt: 5.50, max: 1, type: 'yn' },
            { id: 'MS-21', desc: 'Other significant milestone', unit: '0/1', wt: 5.50, max: 1, type: 'yn' }
          ] },
        { id: 'SC1.3', name: 'Asphalt Progress', wt: 20, items: [
            { id: 'PP-3', desc: 'Asphalt paving km completed vs monthly plan', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] }
      ] },
    { id: 'G2', name: 'Progress vs Elapsed Time', wt: 100, sscs: [
        { id: 'SC2.1', name: 'Schedule Efficiency', wt: 100, items: [
            { id: 'PT-1', desc: 'To-date progress % / elapsed time %', unit: '%', wt: 100, max: 100, type: 'auto' }
          ] }
      ] },
    { id: 'G3', name: 'Cost Management', wt: 100, sscs: [
        { id: 'SC3.1', name: 'Cost Overrun', wt: 60, items: [
            { id: 'CM-1', desc: 'Approved cost increase vs original contract', unit: '%', wt: 100, max: 100, type: 'auto' }
          ] },
        { id: 'SC3.2', name: 'Cost Trend', wt: 40, items: [
            { id: 'CM-2', desc: 'Quarter-over-quarter cost increase rate', unit: '%', wt: 100, max: 100, type: 'auto' }
          ] }
      ] },
    { id: 'G4', name: 'Time Management', wt: 100, sscs: [
        { id: 'SC4.1', name: 'EoT Control', wt: 50, items: [
            { id: 'TM-1', desc: 'Approved EoT vs original duration', unit: '%', wt: 100, max: 100, type: 'auto' }
          ] },
        { id: 'SC4.2', name: 'Schedule Variance', wt: 50, items: [
            { id: 'TM-2', desc: '(Earned Value - Planned Value) / Planned Value', unit: '%', wt: 100, max: 100, type: 'auto' }
          ] }
      ] }
  ];

  goals.push({
    id: 'G5', name: 'Quality Management', wt: 100, sscs: [
      { id: 'SC5.1', name: 'QA/QC System', wt: 15, items: [
          { id: 'QL-1A', desc: 'QAM approved and available on site', unit: '0/1', wt: 25, max: 1, type: 'yn' },
          { id: 'QL-1B', desc: 'QAM implementation effectiveness', unit: '%', wt: 25, max: 100, type: 'pct' },
          { id: 'QL-1C', desc: 'QCM approved and available on site', unit: '0/1', wt: 25, max: 1, type: 'yn' },
          { id: 'QL-1D', desc: 'QCM implementation', unit: '%', wt: 25, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.2', name: 'Testing Compliance', wt: 15, items: [
          { id: 'QL-2A', desc: 'Material quality test frequency vs STS', unit: '%', wt: 50, max: 100, type: 'pct' },
          { id: 'QL-2B', desc: 'Test result conformance rate', unit: '%', wt: 50, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.3', name: 'NCR Closure', wt: 15, items: [
          { id: 'QL-3A', desc: 'Non-conformances closed within correction period', unit: '%', wt: 60, max: 100, type: 'pct' },
          { id: 'QL-3B', desc: 'Repeat NCRs (same issue recurring)', unit: '%', wt: 40, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.4', name: 'RFI Management', wt: 10, items: [
          { id: 'QL-4A', desc: 'RFI rejection rate', unit: '%', wt: 50, max: 100, type: 'pct' },
          { id: 'QL-4B', desc: 'Average RFI response time', unit: 'days', wt: 50, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.5', name: 'Material Quality Control', wt: 15, items: [
          { id: 'MQ-1', desc: 'Material source approval status', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'MQ-2', desc: 'Stockpile management', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'MQ-3', desc: 'Aggregate quality compliance', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'MQ-4', desc: 'Cement/Bitumen quality verification', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'MQ-5', desc: 'Concrete/Asphalt mix design approval', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'MQ-6', desc: 'Reinforcement bar quality', unit: '%', wt: 15, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.6', name: 'Process Control', wt: 15, items: [
          { id: 'PC-1', desc: 'Earthworks: moisture, compaction', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'PC-2', desc: 'Pavement layers: thickness, density', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'PC-3', desc: 'Concrete placement and curing', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'PC-4', desc: 'Drainage structure construction', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'PC-5', desc: 'Trial section execution and approval', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'PC-6', desc: 'Protection of finished works', unit: '%', wt: 10, max: 100, type: 'pct' },
          { id: 'PC-7', desc: 'Workmanship quality', unit: '%', wt: 10, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.7', name: 'Laboratory Management', wt: 10, items: [
          { id: 'LM-1', desc: 'Laboratory establishment per contract', unit: '%', wt: 25, max: 100, type: 'pct' },
          { id: 'LM-2', desc: 'Equipment calibration certificates', unit: '%', wt: 30, max: 100, type: 'pct' },
          { id: 'LM-3', desc: 'Laboratory staffing qualified', unit: '%', wt: 25, max: 100, type: 'pct' },
          { id: 'LM-4', desc: 'Sample management traceability', unit: '%', wt: 20, max: 100, type: 'pct' }
        ] },
      { id: 'SC5.8', name: 'Supplier & Subcontractor', wt: 5, items: [
          { id: 'SQ-1', desc: 'Approved supplier list maintained', unit: '0/1', wt: 30, max: 1, type: 'yn' },
          { id: 'SQ-2', desc: 'Subcontractor quality performance', unit: '%', wt: 40, max: 100, type: 'pct' },
          { id: 'SQ-3', desc: 'Material traceability', unit: '%', wt: 30, max: 100, type: 'pct' }
        ] }
    ]
  });

  if (ct === 'DB') {
    goals.push({
      id: 'G6', name: 'Design Management (DB)', wt: 100, sscs: [
        { id: 'SC6.1_DB', name: 'Submission of Design Schedule', wt: 10, items: [
            { id: 'DS-DB1', desc: 'Submission of Design Schedule', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.2_DB', name: 'Timely Mobilization of Design Team', wt: 10, items: [
            { id: 'DS-DB2', desc: 'Timely Mobilization of Members of Design team', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.3_DB', name: 'Public Consultation during Design', wt: 15, items: [
            { id: 'DS-DB3', desc: 'Public Consultation during Design (For DB Projects)', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.4_DB', name: 'Submission of Draft Design Document', wt: 10, items: [
            { id: 'DS-DB4', desc: 'Submission of Draft Design Document', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.5_DB', name: 'Comment on Draft Design Document', wt: 10, items: [
            { id: 'DS-DB5', desc: 'Comment on Draft Design Document', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.6_DB', name: 'Submission of Final Design Document', wt: 25, items: [
            { id: 'DS-DB6', desc: 'Submission of Final Design Document', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.7_DB', name: 'Application of Value Engineering in Designs', wt: 20, items: [
            { id: 'DS-DB7', desc: 'Application of Value Engineering in Designs', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] }
      ]
    });
  } else {
    goals.push({
      id: 'G6', name: 'Design Management (DBB)', wt: 100, sscs: [
        { id: 'SC6.1_DBB', name: 'Provision of Relevant Design Documents to the Contractor', wt: 10, items: [
            { id: 'DS-DBB1', desc: 'Provision of Relevant Design Documents to the Contractor', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.2_DBB', name: 'Submission of Draft Design Review by the Supervision Consultant', wt: 10, items: [
            { id: 'DS-DBB2', desc: 'Submission of Draft Design Review by the Supervision Consultant', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.3_DBB', name: 'Comment on Draft Design Review by Design Directorate', wt: 10, items: [
            { id: 'DS-DBB3', desc: 'Comment on Draft Design Review by Design Directorate', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.4_DBB', name: 'Comment on Draft Design Review by PE', wt: 10, items: [
            { id: 'DS-DBB4', desc: 'Comment on Draft Design Review by PE', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.5_DBB', name: 'Submission of Final Design Review by the Supervision Consultant', wt: 10, items: [
            { id: 'DS-DBB5', desc: 'Submission of Final Design Review by the Supervision Consultant', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.6_DBB', name: 'Presentation on Design Review Findings', wt: 15, items: [
            { id: 'DS-DBB6', desc: 'Presentation on Design Review Findings', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.7_DBB', name: 'Approval of Design Review Findings', wt: 15, items: [
            { id: 'DS-DBB7', desc: 'Approval of Design Review Findings', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.8_DBB', name: 'Occurance of Design Change/Modification during the Quarter (>3, high)', wt: 10, items: [
            { id: 'DS-DBB8', desc: 'Occurance of Design Change/Modification during the Quarter (>3, high) [Note: For higher frequency, lower marks]', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] },
        { id: 'SC6.9_DBB', name: 'Introduction of Design Modifications outside the original Design', wt: 10, items: [
            { id: 'DS-DBB9', desc: 'Introduction of Design Modifications outside the original Design of Contract [Note: For higher frequency, lower marks]', unit: '%', wt: 100, max: 100, type: 'pct' }
          ] }
      ]
    });
  }

  goals.push({
    id: 'G7', name: 'Claim & Dispute', wt: 100, sscs: [
      { id: 'SC7.1', name: 'Identification and Notification of Potential Claim Causes', wt: 30, items: [
          { id: 'CL-1', desc: 'Identification and Notification of Potential Claim Causes', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] },
      { id: 'SC7.2', name: 'Taking Early Action', wt: 30, items: [
          { id: 'CL-2', desc: 'Taking Early Action/mitigation measures', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] },
      { id: 'SC7.3', name: 'Having proper Claim related Records for Unavoidable Claims', wt: 30, items: [
          { id: 'CL-3', desc: 'Having proper Claim related Records for Unavoidable Claims', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] },
      { id: 'SC7.4', name: 'Claim Assessment & Substantiation', wt: 10, items: [
          { id: 'CL-4', desc: 'Claim Assessment & Substantiation', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] }
    ]
  });

  goals.push({
    id: 'G8', name: 'Risk Management', wt: 100, sscs: [
      { id: 'SC8.1', name: 'Risk Register', wt: 25, items: [
          { id: 'RK-1', desc: 'Risk register updated monthly', unit: '0/1', wt: 100, max: 1, type: 'yn' }
        ] },
      { id: 'SC8.2', name: 'Risk Escalation', wt: 25, items: [
          { id: 'RK-2', desc: 'Average severity index of all recorded project vulnerabilities value divided by 25 (0 - 100%)', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] },
      { id: 'SC8.3', name: 'Mitigation', wt: 25, items: [
          { id: 'RK-3', desc: 'Sum of status values divided by Total Number of Hazards (0 - 100%)', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] },
      { id: 'SC8.4', name: 'Project Risk Index', wt: 25, items: [
          { id: 'RK-4', desc: 'Project Risk Index score', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] }
    ]
  });

  goals.push({
    id: 'G9', name: 'ESOSH Management', wt: 100, sscs: [
      { id: 'SC9.1', name: 'Environmental', wt: 35, items: [
          { id: 'HS-1A', desc: 'EMP approved', unit: '0/1', wt: 20, max: 1, type: 'yn' },
          { id: 'HS-1B', desc: 'SSEMP approved and implemented', unit: '%', wt: 40, max: 100, type: 'pct' },
          { id: 'HS-1C', desc: 'Waste disposal management', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'HS-1D', desc: 'Erosion and sediment control', unit: '%', wt: 20, max: 100, type: 'pct' }
        ] },
      { id: 'SC9.2', name: 'OHS', wt: 40, items: [
          { id: 'HS-2A', desc: 'OHS Management Plan approved', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'HS-2B', desc: 'OHS Plan implementation', unit: '%', wt: 25, max: 100, type: 'pct' },
          { id: 'HS-2C', desc: 'PPE availability and use', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'HS-2D', desc: 'Clinic and ambulance provision', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'HS-2E', desc: "Workmen's Compensation Insurance", unit: '0/1', wt: 10, max: 1, type: 'yn' },
          { id: 'HS-2F', desc: 'Workers site facilities', unit: '%', wt: 15, max: 100, type: 'pct' }
        ] },
      { id: 'SC9.3', name: 'Traffic Management', wt: 25, items: [
          { id: 'HS-3A', desc: 'TMP approved', unit: '0/1', wt: 30, max: 1, type: 'yn' },
          { id: 'HS-3B', desc: 'TMP implementation', unit: '%', wt: 40, max: 100, type: 'pct' },
          { id: 'HS-3C', desc: 'Traffic incident reporting', unit: '%', wt: 30, max: 100, type: 'pct' }
        ] }
    ]
  });

  goals.push({
    id: 'G10', name: 'ROW Management', wt: 100, sscs: [
      { id: 'SC10.1', name: 'ROW Clearance', wt: 50, items: [
          { id: 'RW-1', desc: 'ROW Obstruction free Section vs ROW Request By Contractor', unit: '%', wt: 100, max: 100, type: 'auto' }
        ] },
      { id: 'SC10.2', name: 'Compensation', wt: 30, items: [
          { id: 'RW-2A', desc: 'Properties identified, measured, evaluated', unit: '%', wt: 40, max: 100, type: 'pct' },
          { id: 'RW-2B', desc: 'Compensation paid to owners', unit: '%', wt: 30, max: 100, type: 'pct' },
          { id: 'RW-2C', desc: 'ROW Obstruction free Section vs ROW Request By Contractor', unit: '%', wt: 30, max: 100, type: 'pct' }
        ] },
      { id: 'SC10.3', name: 'ROW Reporting', wt: 20, items: [
          { id: 'RW-3', desc: 'Monthly ROW report completeness', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] }
    ]
  });

  goals.push({
    id: 'G11', name: 'Stakeholder Management', wt: 100, sscs: [
      { id: 'SC11.1', name: 'Grievance', wt: 40, items: [
          { id: 'SH-1A', desc: 'Grievance handling mechanism established', unit: '0/1', wt: 30, max: 1, type: 'yn' },
          { id: 'SH-1B', desc: 'Grievance response within 14 days', unit: '%', wt: 70, max: 100, type: 'pct' }
        ] },
      { id: 'SC11.2', name: 'Engagement', wt: 30, items: [
          { id: 'SH-2A', desc: 'Awareness creation sessions conducted', unit: '%', wt: 50, max: 100, type: 'pct' },
          { id: 'SH-2B', desc: 'Corporate responsibility assistance', unit: '%', wt: 50, max: 100, type: 'pct' }
        ] },
      { id: 'SC11.3', name: 'Local Content', wt: 30, items: [
          { id: 'SH-3A', desc: 'Local workforce employed', unit: '%', wt: 50, max: 100, type: 'pct' },
          { id: 'SH-3B', desc: 'Local sub-contractors engaged', unit: '%', wt: 50, max: 100, type: 'pct' }
        ] }
    ]
  });

  goals.push({
    id: 'G12', name: 'Contract Compliance', wt: 100, sscs: [
      { id: 'SC12.1', name: 'Documentation', wt: 35, items: [
          { id: 'CC-1A', desc: 'Work Programme submitted/updated', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'CC-1B', desc: 'Monthly Action Plan submitted', unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'CC-1C', desc: "Contractor's MPR submitted", unit: '%', wt: 20, max: 100, type: 'pct' },
          { id: 'CC-1D', desc: "Consultant's MPR submitted", unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'CC-1E', desc: 'Monthly Statement submitted', unit: '%', wt: 15, max: 100, type: 'pct' },
          { id: 'CC-1F', desc: 'Daily Site Record maintained', unit: '%', wt: 10, max: 100, type: 'pct' }
        ] },
      { id: 'SC12.2', name: 'Subcontractor', wt: 30, items: [
          { id: 'CC-2A', desc: 'Mandatory sub-contractors engaged', unit: '%', wt: 60, max: 100, type: 'pct' },
          { id: 'CC-2B', desc: 'Sub-contractor selection competitive', unit: '0/1', wt: 40, max: 1, type: 'yn' }
        ] },
      { id: 'SC12.3', name: 'Insurance & Guarantees', wt: 20, items: [
          { id: 'CC-3A', desc: 'Performance Guarantee valid', unit: '0/1', wt: 25, max: 1, type: 'yn' },
          { id: 'CC-3B', desc: 'Advance Payment Guarantee valid', unit: '0/1', wt: 20, max: 1, type: 'yn' },
          { id: 'CC-3C', desc: 'Retention Money Guarantee valid', unit: '0/1', wt: 15, max: 1, type: 'yn' },
          { id: 'CC-3D', desc: 'CAR Insurance valid', unit: '0/1', wt: 20, max: 1, type: 'yn' },
          { id: 'CC-3E', desc: 'Professional Indemnity Insurance valid', unit: '0/1', wt: 10, max: 1, type: 'yn' },
          { id: 'CC-3F', desc: 'Plant & Equipment Insurance valid', unit: '0/1', wt: 10, max: 1, type: 'yn' }
        ] },
      { id: 'SC12.4', name: "Engineer's Facilities", wt: 15, items: [
          { id: 'CC-4', desc: 'Facilities provided for Engineer', unit: '%', wt: 100, max: 100, type: 'pct' }
        ] }
    ]
  });

  if (project && project.kpiAllocated && Array.isArray(project.kpiAllocated)) {
    project.kpiAllocated.forEach(kpi => {
      // Strict contract type guard for G6 (Design Management)
      if (kpi.goalId === 'G6') {
        if (ct === 'DB') {
          if (kpi.sscId.endsWith('_DBB') || kpi.itemId.startsWith('DS-DBB') || (kpi.sscId.includes('DBB') && !kpi.sscId.endsWith('_DB'))) {
            return;
          }
        } else {
          if (kpi.sscId.endsWith('_DB') || (kpi.itemId.startsWith('DS-DB') && !kpi.itemId.startsWith('DS-DBB')) || (kpi.sscId.includes('_DB') && !kpi.sscId.endsWith('_DBB'))) {
            return;
          }
        }
      }

      // Find the parent goal
      let goal = goals.find(g => g.id === kpi.goalId);
      if (!goal) {
        goal = {
          id: kpi.goalId,
          name: kpi.goalName || `Group ${kpi.goalId}`,
          wt: kpi.goalWt || 100,
          sscs: []
        };
        goals.push(goal);
      }

      // Check if subgroup already exists inside the goal
      let ssc = goal.sscs.find(s => s.id === kpi.sscId);
      if (!ssc) {
        ssc = {
          id: kpi.sscId,
          name: kpi.sscName || `Subgroup ${kpi.sscId}`,
          wt: kpi.sscWt || 20,
          items: []
        };
        goal.sscs.push(ssc);
      } else {
        // If it exists, let's ensure its weight is updated to the one stored in kpiAllocated
        if (kpi.sscWt !== undefined) {
          ssc.wt = kpi.sscWt;
        }
        if (kpi.sscName !== undefined && kpi.sscName) {
          ssc.name = kpi.sscName;
        }
      }

      // Check if item exists in subgroup
      const hasItem = ssc.items.some(it => it.id === kpi.itemId);
      if (!hasItem) {
        ssc.items.push({
          id: kpi.itemId,
          desc: kpi.desc,
          unit: kpi.unit || '%',
          wt: kpi.itemWt,
          max: kpi.max || 100,
          type: kpi.type || 'pct'
        });
      } else {
        // If item exists, update its weight
        const existingItem = ssc.items.find(it => it.id === kpi.itemId);
        if (existingItem) {
          existingItem.wt = kpi.itemWt;
          existingItem.desc = kpi.desc;
        }
      }
    });
  }

  // Final cleanup on G6 goal to strictly enforce contract type matching
  const g6Goal = goals.find(g => g.id === 'G6');
  if (g6Goal) {
    if (ct === 'DB') {
      g6Goal.name = 'Design Management (DB)';
      g6Goal.sscs = g6Goal.sscs.filter(ssc => {
        if (ssc.id.endsWith('_DBB') || ssc.id.includes('DBB')) return false;
        ssc.items = ssc.items.filter(it => !it.id.startsWith('DS-DBB'));
        return ssc.items.length > 0;
      });
    } else {
      g6Goal.name = 'Design Management (DBB)';
      g6Goal.sscs = g6Goal.sscs.filter(ssc => {
        if (ssc.id.endsWith('_DB') && !ssc.id.endsWith('_DBB')) return false;
        ssc.items = ssc.items.filter(it => !it.id.startsWith('DS-DB') || it.id.startsWith('DS-DBB'));
        return ssc.items.length > 0;
      });
    }
  }

  if (project && project.kpiDeletedSubgroups && Array.isArray(project.kpiDeletedSubgroups)) {
    const deletedSet = new Set(project.kpiDeletedSubgroups);
    goals.forEach(g => {
      g.sscs = g.sscs.filter(ssc => !deletedSet.has(ssc.id));
    });
  }

  if (project && project.kpiDeletedItems && Array.isArray(project.kpiDeletedItems)) {
    const deletedItemsSet = new Set(project.kpiDeletedItems);
    goals.forEach(g => {
      g.sscs.forEach(ssc => {
        ssc.items = ssc.items.filter(it => !deletedItemsSet.has(it.id));
      });
    });
  }

  const standardRiskWeights = getStandardRiskEvaluationWeights();
  const g8Goal = goals.find(g => g.id === 'G8');
  if (g8Goal) {
    g8Goal.sscs.forEach(ssc => {
      const stdWt = standardRiskWeights[ssc.id];
      const projectWt = project?.riskEvaluationWeights?.[ssc.id];
      const resolvedWt =
        typeof stdWt === 'number' && Number.isFinite(stdWt) && stdWt >= 0
          ? stdWt
          : projectWt;
      if (typeof resolvedWt === 'number' && Number.isFinite(resolvedWt) && resolvedWt >= 0) {
        ssc.wt = resolvedWt;
      }
    });
  }

  return goals;
}

export function flattenKpi(goals: ReturnType<typeof buildKpiHierarchy>, zeroDefault: boolean = false): KpiAllocatedItem[] {
  const arr: KpiAllocatedItem[] = [];
  goals.forEach(g => {
    const isRiskManagement = g.id === 'G8';
    g.sscs.forEach(ssc => {
      ssc.items.forEach(it => {
        let alloc = 0;
        if (zeroDefault && !isRiskManagement) {
          alloc = 0;
        } else {
          if (it.id === 'DS-DBB1') alloc = 100;
          else if (it.id === 'DS-DBB2') alloc = 100;
          else if (it.id === 'DS-DBB3') alloc = 100;
          else if (it.id === 'DS-DBB4') alloc = 100;
          else if (it.id === 'DS-DBB5') alloc = 100;
          else if (it.id === 'DS-DBB6') alloc = 33.333; // 5% out of 15%
          else if (it.id === 'DS-DBB7') alloc = 66.667; // 10% out of 15%
          else if (it.id === 'DS-DBB8') alloc = 80;     // 8% out of 10%
          else if (it.id === 'DS-DBB9') alloc = 80;     // 8% out of 10%
          else if (it.id === 'DS-DB1') alloc = 100;
          else if (it.id === 'DS-DB2') alloc = 90;
          else if (it.id === 'DS-DB3') alloc = 80;
          else if (it.id === 'DS-DB4') alloc = 100;
          else if (it.id === 'DS-DB5') alloc = 90;
          else if (it.id === 'DS-DB6') alloc = 100;
          else if (it.id === 'DS-DB7') alloc = 85;
          else if (it.id === 'CL-1') alloc = 90;        // 27% out of 30%
          else if (it.id === 'CL-2') alloc = 90;        // 27% out of 30%
          else if (it.id === 'CL-3') alloc = 93.333;    // 28% out of 30%
          else if (it.id === 'CL-4') alloc = 90;        // 9% out of 10%
          else alloc = it.type === 'yn' ? it.max : (it.type === 'auto' ? 0 : it.max * 0.7);
        }

        arr.push({
          goalId: g.id,
          goalName: g.name,
          goalWt: g.wt,
          sscId: ssc.id,
          sscName: ssc.name,
          sscWt: ssc.wt,
          itemId: it.id,
          desc: it.desc,
          unit: it.unit,
          itemWt: it.wt,
          max: it.max,
          type: it.type,
          alloc,
          naActive: false
        });
      });
    });
  });
  return arr;
}

export function generateKpiAllocated(ct: 'DB' | 'DBB' | string, zeroDefault: boolean = false): KpiAllocatedItem[] {
  return flattenKpi(buildKpiHierarchy(ct), zeroDefault);
}

export function getIntegratedKpiAllocated(project: Project): KpiAllocatedItem[] {
  // 1. Core Elapsed progress calculations
  const isClosed = isProjectClosed(project.status);
  const isCompleted = project.status === 'Completed' || isClosed;
  const s = parseLocalDate(project.startDate) || new Date();
  const rc = getRevisedCompletionDate(s, project.origDays, project.eotDays || 0, project.interimEotDays || 0) || s;
  const now = new Date();
  
  let elapsed = 0;
  if (isCompleted || isClosed) {
    elapsed = 100;
  } else if (rc.getTime() - s.getTime() > 0) {
    elapsed = Math.min(100, Math.max(0, ((now.getTime() - s.getTime()) / (rc.getTime() - s.getTime())) * 100));
  }
  const ratio = elapsed > 0 ? (project.physicalProgress / elapsed) * 100 : 0;
  
  // Cost Overrun % = ((Revised Contract amount - Original Contract amount) / (Original Contract amount)) * 100
  const origContractVal = project.contractAmountEtb || ((project.origAmount || 0) * 1_000_000) || (project.origAmount || 0);
  const revContractVal = project.revisedContractAmountEtb
    ? project.revisedContractAmountEtb
    : (origContractVal + ((project.variation || 0) > 10000 ? (project.variation || 0) : ((project.variation || 0) * 1_000_000)));
  const costOverrunPct = origContractVal > 0
    ? ((revContractVal - origContractVal) / origContractVal) * 100
    : 0;
  const timeOverrunPct = project.origDays > 0 ? (project.eotDays / project.origDays) * 100 : 0;

  // 2. Right of Way (ROW) calculated clearance & utilities relocation
  const rowMetricsList = project.rowMetrics || [];
  const projectLengthVal = project.lengthKm > 0 ? project.lengthKm : 1;

  const rowEval = getEffectiveRowEvaluation(project);
  const rowClearMetric = rowEval.clearedKm;
  const rowRequestedMetric = rowEval.requestedKm;
  // Comparison for any ROW evaluation is strictly between ROW Request By Contractor and ROW Obstruction free Section
  const rowEvaluationDenominator = rowRequestedMetric > 0 ? rowRequestedMetric : projectLengthVal;
  const rowPercent = (rowClearMetric / rowEvaluationDenominator) * 100;

  const measureMetricObj = rowMetricsList.find(m => {
    const n = m.name.toLowerCase();
    return n.includes('properties identified') || n.includes('measurement identification');
  });
  const measureMetricVal = measureMetricObj ? measureMetricObj.value : 0;
  const measurePercent = (measureMetricVal / projectLengthVal) * 100;

  const compMetricVal = rowMetricsList.find(m => m.name === 'Compensation Paid by ERA')?.value || 0;
  const compPercent = (compMetricVal / projectLengthVal) * 100;

  const matReqVal = rowMetricsList.find(m => m.name === 'Material Source Requested (No)')?.value || 0;
  const matHandVal = rowMetricsList.find(m => m.name === 'Material Source Handedover (No)')?.value || 0;
  const poleReqVal = rowMetricsList.find(m => m.name === 'Electric Pole Removal Requested (No)')?.value || 0;
  const poleHandVal = rowMetricsList.find(m => m.name === 'Electric Pole Removal Handedover (No)')?.value || 0;

  const matRatioVal = matReqVal > 0 ? (matHandVal / matReqVal) * 100 : (matReqVal === 0 && matHandVal === 0 ? 0 : 100);
  const poleRatioVal = poleReqVal > 0 ? (poleHandVal / poleReqVal) * 100 : (poleReqVal === 0 && poleHandVal === 0 ? 0 : 100);
  const utilitiesCompletenessVal = (matReqVal === 0 && matHandVal === 0 && poleReqVal === 0 && poleHandVal === 0)
    ? 0
    : (matRatioVal + poleRatioVal) / 2;

  // 3. Bonds / Guarantees statuses check
  const isBondValidStatus = (st?: string) => {
    if (!st) return false;
    const s = st.trim().toLowerCase();
    return s === 'valid' || s === 'recovered' || s === 'returned' || s === 'amortized' || s === 'fully amortized';
  };
  const isBondExpiredStatus = (st?: string) => {
    if (!st) return false;
    const s = st.trim().toLowerCase();
    return s === 'expired';
  };

  const evaluateBondItem = (bonds: any[], predicate: (b: any) => boolean) => {
    const matched = bonds.filter(
      b => b && predicate(b) && String(b.status || '').trim().toLowerCase() !== 'n/a'
    );
    if (matched.length === 0) {
      return { naActive: true, alloc: 0 };
    }
    const hasExpired = matched.some(b => isBondExpiredStatus(b.status));
    if (hasExpired) {
      return { naActive: false, alloc: 0 };
    }
    const hasValidOrRecovered = matched.some(b => isBondValidStatus(b.status));
    if (hasValidOrRecovered) {
      return { naActive: false, alloc: 1 };
    }
    return { naActive: false, alloc: 0 };
  };

  // 4. EVM Calculations for SC4.2 (Schedule Variance) via unified engine
  const evm = calculateProjectEvm(project);
  const { PV, SV_pct } = evm;

  // 4b. Live Telemetry for Linear & Pavement KPIs (EFY Plan vs Daily Activities), Submittals, and Defects
  const progressCalc = calculateProgressKpiScores(project, project.kpiActiveMonth);
  const autoPp3Score: number | null =
    progressCalc.pavement.usesEfyPlan ||
    progressCalc.pavement.usesDailyActivities ||
    progressCalc.pavement.pp3Score > 0 ||
    (project.linearPlan?.asphalt?.plannedKm ?? 0) > 0 ||
    project.physicalProgress === 0
      ? progressCalc.pavement.pp3Score
      : null;

  const dedupSubmittals = deduplicateSubmittals(project.supervisionConsultant?.submittalKpis || []);
  const rfiSubmittals = dedupSubmittals.filter(isRfiRecord);
  const techSubmittals = dedupSubmittals.filter(s => !isRfiRecord(s));
  const wirSubmittals = techSubmittals.filter(s => {
    const t = String(s.type || '').toLowerCase();
    return t.includes('wir') || t.includes('work inspection');
  });
  const materialSubmittals = techSubmittals.filter(s => String(s.type || '').toLowerCase().includes('material'));

  const dailyActs = project.dailyActivities || [];
  const dailyQcEvaluated = dailyActs.filter(d => Boolean(d.qcStatus && d.qcStatus.trim().length > 0));
  const dailyQcPassed = dailyQcEvaluated.filter(d => {
    const st = String(d.qcStatus || '').toLowerCase();
    return st.includes('approved') || st.includes('passed') || st.includes('pass');
  });

  const wirPassedCount = wirSubmittals.filter(w => isSubmittalApproved(w.status)).length;
  const totalQcSamples = wirSubmittals.length + dailyQcEvaluated.length;
  const autoQl2bScore: number | null = totalQcSamples > 0
    ? Math.min(100, Math.max(0, ((wirPassedCount + dailyQcPassed.length) / totalQcSamples) * 100))
    : null;

  const dlpList = project.dlpDefects || [];
  const autoQl3aScore: number | null = dlpList.length > 0
    ? Math.min(100, Math.max(0, (dlpList.filter(d => d.status === 'Closed' || d.status === 'Rectified').length / dlpList.length) * 100))
    : null;

  const autoQl4aScore: number | null = rfiSubmittals.length > 0
    ? Math.min(100, Math.max(0, (rfiSubmittals.filter(r => !isSubmittalRejected(r.status) && !isSubmittalRejected(r.rfiStatus)).length / rfiSubmittals.length) * 100))
    : null;

  const autoQl4bScore: number | null = rfiSubmittals.length > 0
    ? Math.min(100, Math.max(0, (rfiSubmittals.filter(r => {
        const target = r.targetDays || 7;
        let elapsed = typeof r.actualDays === 'number' ? r.actualDays : 0;
        if (r.actualDays === undefined && r.submittedDate) {
          const sDate = new Date(r.submittedDate);
          const eDate = r.respondedDate ? new Date(r.respondedDate) : new Date();
          if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
            elapsed = Math.max(0, Math.floor((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)));
          }
        }
        return elapsed <= target;
      }).length / rfiSubmittals.length) * 100))
    : null;

  const autoMq1Score: number | null = materialSubmittals.length > 0
    ? Math.min(100, Math.max(0, (materialSubmittals.filter(m => isSubmittalApproved(m.status)).length / materialSubmittals.length) * 100))
    : null;

  const hasMonthlyMpr =
    (project.monthly || []).some(m => Number(m.actual || 0) > 0) ||
    (project.progressPlanHistory?.length || 0) > 0 ||
    (project.progressPlan?.actual?.month || 0) > 0;
  const autoCc1cScore: number | null = hasMonthlyMpr ? 100 : (project.physicalProgress === 0 ? 0 : null);
  const autoCc1fScore: number | null = dailyActs.length > 0 ? 100 : (project.physicalProgress === 0 ? 0 : null);

  // 5. Build map with both DB and DBB default items to allow dual-evaluation
  const dbDefaults = generateKpiAllocated('DB');
  const dbbDefaults = generateKpiAllocated('DBB');
  const mergedMap: Record<string, KpiAllocatedItem> = {};

  dbbDefaults.forEach(item => {
    mergedMap[item.itemId] = item;
  });
  dbDefaults.forEach(item => {
    mergedMap[item.itemId] = item;
  });

  if (project.kpiAllocated && Array.isArray(project.kpiAllocated)) {
    project.kpiAllocated.forEach(item => {
      if (mergedMap[item.itemId]) {
        mergedMap[item.itemId] = {
          ...mergedMap[item.itemId],
          alloc: item.alloc,
          naActive: item.naActive,
          isOverridden: item.isOverridden,
          sscName: item.sscName !== undefined ? item.sscName : mergedMap[item.itemId].sscName,
          sscWt: item.sscWt !== undefined ? item.sscWt : mergedMap[item.itemId].sscWt
        };
      } else {
        mergedMap[item.itemId] = item;
      }
    });
  }

  const standardRiskWeights = getStandardRiskEvaluationWeights();
  Object.values(mergedMap).forEach(item => {
    if (item.goalId === 'G8') {
      const stdWt = standardRiskWeights[item.sscId];
      const projectWt = project.riskEvaluationWeights?.[item.sscId];
      const resolvedWt =
        typeof stdWt === 'number' && Number.isFinite(stdWt) && stdWt >= 0
          ? stdWt
          : projectWt;
      if (typeof resolvedWt === 'number' && Number.isFinite(resolvedWt) && resolvedWt >= 0) {
        item.sscWt = resolvedWt;
      }
    }
  });

  let allKpis = Object.values(mergedMap);

  // Filter G6 (Design Management) items based on the project's contract type only
  const ct = project.contractType || 'DBB';
  allKpis = allKpis.filter(k => {
    if (k.goalId === 'G6') {
      if (ct === 'DB') {
        // Design-Build: Only keep DB criteria
        return k.sscId.endsWith('_DB') || (k.itemId.startsWith('DS-DB') && !k.itemId.startsWith('DS-DBB'));
      } else {
        // Design-Bid-Build: Only keep DBB criteria
        return k.sscId.endsWith('_DBB') || k.itemId.startsWith('DS-DBB');
      }
    }
    return true;
  });

  if (project.kpiDeletedSubgroups && Array.isArray(project.kpiDeletedSubgroups)) {
    const deletedSet = new Set(project.kpiDeletedSubgroups);
    allKpis = allKpis.filter(k => !deletedSet.has(k.sscId));
  }

  if (project.kpiDeletedItems && Array.isArray(project.kpiDeletedItems)) {
    const deletedItemsSet = new Set(project.kpiDeletedItems);
    allKpis = allKpis.filter(k => !deletedItemsSet.has(k.itemId));
  }

  const rk1Item = mergedMap['RK-1'];
  let isRk1No = false;
  if (rk1Item) {
    if (rk1Item.isOverridden) {
      isRk1No = rk1Item.alloc >= (rk1Item.max || 1);
    } else {
      const roadRisks = project.risks || [];
      isRk1No = roadRisks.length === 0;
    }
  }

  return allKpis.map(k => {
    let computedAlloc = k.alloc;
    let computedNaActive = k.naActive || false;

    if (k.itemId === 'PP-1') {
      if (k.isOverridden && k.alloc !== undefined) {
        computedAlloc = k.alloc;
      } else {
        computedAlloc = progressCalc.pp1Score;
      }
    } else if (k.itemId === 'PP-3') {
      if (k.isOverridden && k.alloc !== undefined) {
        computedAlloc = k.alloc;
      } else if (autoPp3Score !== null) {
        computedAlloc = Number(autoPp3Score.toFixed(2));
      }
    } else if (k.itemId === 'PT-1') {
      computedAlloc = Math.min(100, Math.max(0, ratio));
    } else if (k.itemId === 'CM-1') {
      computedAlloc = (origContractVal <= 0 || project.physicalProgress === 0) ? 0 : Math.max(0, Math.min(100, 100 - costOverrunPct));
    } else if (k.itemId === 'CM-2') {
      const cm1Score = (origContractVal <= 0 || project.physicalProgress === 0) ? 0 : Math.max(0, Math.min(100, 100 - costOverrunPct));
      if (k.isOverridden && k.alloc !== undefined) {
        computedAlloc = k.alloc;
      } else {
        // If there is no Quarter-over-quarter cost increase rate, evaluate G3 Cost Management based on Approved cost increase vs original contract (CM-1)
        computedAlloc = cm1Score;
      }
    } else if (k.itemId === 'TM-1') {
      computedAlloc = (project.origDays <= 0 || project.physicalProgress === 0) ? 0 : Math.max(0, Math.min(100, 100 - timeOverrunPct));
    } else if (k.itemId === 'TM-2') {
      computedAlloc = (project.physicalProgress === 0 || PV <= 0) ? 0 : Math.max(0, Math.min(100, 100 + SV_pct));
    } else if (k.itemId === 'QL-2B' && autoQl2bScore !== null) {
      computedAlloc = Number(autoQl2bScore.toFixed(2));
    } else if (k.itemId === 'QL-3A' && autoQl3aScore !== null) {
      computedAlloc = Number(autoQl3aScore.toFixed(2));
    } else if (k.itemId === 'QL-4A' && autoQl4aScore !== null) {
      computedAlloc = Number(autoQl4aScore.toFixed(2));
    } else if (k.itemId === 'QL-4B' && autoQl4bScore !== null) {
      computedAlloc = Number(autoQl4bScore.toFixed(2));
    } else if (k.itemId === 'MQ-1' && autoMq1Score !== null) {
      computedAlloc = Number(autoMq1Score.toFixed(2));
    } else if (k.itemId === 'RW-1') {
      computedAlloc = Math.min(100, Math.max(0, rowPercent));
    } else if (k.itemId === 'RW-2A') {
      computedAlloc = Math.min(100, Math.max(0, measurePercent));
    } else if (k.itemId === 'RW-2B') {
      computedAlloc = Math.min(100, Math.max(0, compPercent));
    } else if (k.itemId === 'RW-2C') {
      computedAlloc = Math.min(100, Math.max(0, rowPercent)); // Cleared of obstructions corresponds to compensated properties removed
    } else if (k.itemId === 'RW-3') {
      computedAlloc = Math.min(100, Math.max(0, utilitiesCompletenessVal));
    } else if (k.itemId === 'CC-1A') {
      computedAlloc = project.workProgram.length > 0 ? 100 : 0;
    } else if (k.itemId === 'CC-1C' && autoCc1cScore !== null) {
      computedAlloc = autoCc1cScore;
    } else if (k.itemId === 'CC-1F' && autoCc1fScore !== null) {
      computedAlloc = autoCc1fScore;
    } else if (k.itemId === 'CC-3A') {
      const res = evaluateBondItem(project.bonds || [], b => (b.type || '').toLowerCase().includes('performance'));
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'CC-3B') {
      const res = evaluateBondItem(project.bonds || [], b => (b.type || '').toLowerCase().includes('advance'));
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'CC-3C') {
      const res = evaluateBondItem(project.bonds || [], b => (b.type || '').toLowerCase().includes('retention'));
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'CC-3D') {
      const res = evaluateBondItem(project.bonds || [], b => {
        const t = (b.type || '').toLowerCase();
        return t.includes('car') || t.includes('all risk') || t.includes('all-risk');
      });
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'CC-3E') {
      const res = evaluateBondItem(project.bonds || [], b => {
        const t = (b.type || '').toLowerCase();
        return t.includes('indemnity') || t.includes('professional');
      });
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'CC-3F') {
      const res = evaluateBondItem(project.bonds || [], b => {
        const t = (b.type || '').toLowerCase();
        return t.includes('plant') || t.includes('equipment') || t.includes('machinery') || t.includes('(cpm)');
      });
      computedAlloc = res.alloc;
      computedNaActive = res.naActive;
    } else if (k.itemId === 'RK-1' || k.itemId === 'RK-2' || k.itemId === 'RK-3' || k.itemId === 'RK-4') {
      const roadRisks = project.risks || [];
      const activeRisks = roadRisks.filter(r => r.status === 'Active');

      if (k.itemId === 'RK-1') {
        // SC8.1: Risk Register - if there is a risk registered give 0%, if not give 100%
        const hasRisks = roadRisks.length > 0;
        computedAlloc = hasRisks ? 0 : 1; // Since max is 1, 0 represents 0%, 1 represents 100%
      } else if (k.itemId === 'RK-2') {
        // SC8.2: Risk Escalation = (Average severity index / 25) * 100%
        const totalRisksCount = roadRisks.length;
        const sumExposure = roadRisks.reduce((sum, r) => sum + r.probability * r.impact, 0);
        const meanSeverity = totalRisksCount > 0 ? (sumExposure / totalRisksCount) : 0;
        computedAlloc = (meanSeverity / 25) * 100;
      } else if (k.itemId === 'RK-3') {
        // SC8.3: Mitigation = (Sum of status values / Total Number of Hazards) * 100%
        // Status Values: Retired = 0, Mitigated = 0.5, Active = 1.0
        const getStatusVal = (status: string) => {
          if (status === 'Retired') return 0;
          if (status === 'Mitigated') return 0.5;
          return 1; // Active
        };
        const totalRisksCount = roadRisks.length;
        const sumStatusValues = roadRisks.reduce((sum, r) => sum + getStatusVal(r.status), 0);
        const totalHazardsDenom = totalRisksCount > 0 ? totalRisksCount : 1;
        computedAlloc = totalRisksCount > 0 
          ? Math.min(100, Math.max(0, (sumStatusValues / totalHazardsDenom) * 100))
          : 0;
      } else if (k.itemId === 'RK-4') {
        // SC8.4: Project Risk Index - based on Mean Risk Exposure value: if 0 -> 0%, if 25 -> 100%
        const totalRisksCount = roadRisks.length;
        const sumExposure = roadRisks.reduce((sum, r) => sum + r.probability * r.impact, 0);
        const meanRiskExposure = totalRisksCount > 0 ? (sumExposure / totalRisksCount) : 0;
        computedAlloc = (meanRiskExposure / 25) * 100;
      }

      if (isRk1No) {
        computedAlloc = k.itemId === 'RK-1' ? 1 : 100;
      }
    }

    let alloc = k.isOverridden ? k.alloc : computedAlloc;
    let naActive = k.isOverridden ? (k.naActive || false) : computedNaActive;

    if (isRk1No && (k.itemId === 'RK-1' || k.itemId === 'RK-2' || k.itemId === 'RK-3' || k.itemId === 'RK-4')) {
      alloc = k.itemId === 'RK-1' ? 1 : 100;
    }

    return {
      ...k,
      alloc,
      naActive,
      isOverridden: k.isOverridden || false
    };
  });
}

export const defaultSupervisionConsultant = (): SupervisionConsultantInfo => ({
  firmName: "LEA Associates South Asia JV in Association with SABA Engineering PLC",
  associationType: "Joint Venture (JV)",
  jvPartners: "LEA Associates South Asia Pvt. Ltd. (Lead) & SABA Engineering PLC (Local Partner)",
  contractRefNo: "ERA/SC/DGM-MM/01/2020",
  contractSignDate: "2020-04-15",
  commencementDate: "2020-12-29",
  originalCompletionDate: "2023-12-28",
  revisedCompletionDate: "2025-12-28",
  originalFeeEtb: 48500000.00,
  revisedFeeEtb: 62450000.00,
  enableUsdPayments: true,
  originalFeeUsd: 850000.00,
  revisedFeeUsd: 1100000.00,
  contractType: "Time-Based",
  residentEngineerName: "Eng. Girma Bekele (PE, MSc)",
  residentEngineerPhone: "+251 91 145 7890",
  residentEngineerEmail: "girma.bekele@leaconsult.com",
  headOfficeAddress: "Bole Sub-City, Kebele 03, House #1420, Addis Ababa, Ethiopia",
  siteOfficeLocation: "Daye Town, Main Supervision Camp KM 0+000, Sidama Region",
  scopeOfServices: "Full construction supervision, design review, quality assurance & materials testing, measurement & certification of contractor claims, environmental & social monitoring.",
  performanceRating: "Satisfactory",
  personnel: [
    {
      id: 'pers_1',
      name: 'Eng. Girma Bekele',
      position: 'Resident Engineer / Team Leader',
      category: 'Key Personnel',
      assignmentDate: '2020-12-29',
      qualification: 'MSc Highway & Transportation Engineering, PE (Civil)',
      yearsExperience: 24,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 34.5,
      contactPhone: '+251 91 145 7890',
      contactEmail: 'girma.bekele@leaconsult.com',
      siteStation: 'Daye Main Camp',
      remarks: 'Overall project administration, contractual decisions, and IPC certification.'
    },
    {
      id: 'pers_2',
      name: 'Eng. Yohannes Tadesse',
      position: 'Senior Highway / Pavement Engineer',
      category: 'Key Personnel',
      assignmentDate: '2021-01-15',
      qualification: 'BSc Civil Engineering, MSc Pavement Eng',
      yearsExperience: 18,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 33.0,
      contactPhone: '+251 91 234 5678',
      contactEmail: 'yohannes.t@leaconsult.com',
      siteStation: 'Section 1 (KM 0-35)',
      remarks: 'Alignment review, subgrade inspection, asphalt mix design verification.'
    },
    {
      id: 'pers_3',
      name: 'Eng. Birhanu Kebede',
      position: 'Senior Structural / Bridge Engineer',
      category: 'Key Personnel',
      assignmentDate: '2021-02-01',
      qualification: 'MSc Structural Engineering',
      yearsExperience: 16,
      status: 'Active',
      manMonthsAllocated: 24,
      manMonthsInput: 21.5,
      contactPhone: '+251 91 345 6789',
      contactEmail: 'birhanu.k@leaconsult.com',
      siteStation: 'Major Bridge Sites (Melka Desta)',
      remarks: 'Supervising RC bridge foundations, box culverts, and retaining structures.'
    },
    {
      id: 'pers_4',
      name: 'Ato Solomon Mengistu',
      position: 'Materials & Geotechnical Engineer',
      category: 'Key Personnel',
      assignmentDate: '2021-01-10',
      qualification: 'BSc Geology / Civil Eng, Material Specialist',
      yearsExperience: 15,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 34.0,
      contactPhone: '+251 91 456 7890',
      contactEmail: 'solomon.m@leaconsult.com',
      siteStation: 'Central Field Laboratory',
      remarks: 'Quarry suitability, crushing tests, compaction & bitumen penetration tests.'
    },
    {
      id: 'pers_5',
      name: 'Ato Daniel Haile',
      position: 'Chief Senior Surveyor',
      category: 'Non-Key Professional',
      assignmentDate: '2021-01-05',
      qualification: 'BSc Surveying & Geomatics',
      yearsExperience: 12,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 35.0,
      contactPhone: '+251 91 567 8901',
      contactEmail: 'daniel.h@leaconsult.com',
      siteStation: 'Full Corridor (KM 0-65)',
      remarks: 'Ground control network verification, cross-section leveling, volumetric surveys.'
    },
    {
      id: 'pers_6',
      name: 'W/ro Selamawit Alemu',
      position: 'Quantity Surveyor / Contract Specialist',
      category: 'Key Personnel',
      assignmentDate: '2021-03-01',
      qualification: 'BSc Civil Eng, Certificate in FIDIC Contracts',
      yearsExperience: 14,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 32.5,
      contactPhone: '+251 91 678 9012',
      contactEmail: 'selamawit.a@leaconsult.com',
      siteStation: 'Daye Main Camp',
      remarks: 'Measurement validation, BOQ checking, price escalation & variation calculations.'
    },
    {
      id: 'pers_7',
      name: 'Ato Mesfin Desta',
      position: 'Environmental & Social Safeguard Specialist',
      category: 'Non-Key Professional',
      assignmentDate: '2021-04-15',
      qualification: 'MSc Environmental Science',
      yearsExperience: 11,
      status: 'Active',
      manMonthsAllocated: 18,
      manMonthsInput: 16.0,
      contactPhone: '+251 91 789 0123',
      contactEmail: 'mesfin.d@leaconsult.com',
      siteStation: 'Corridor & Borrow Pits',
      remarks: 'Borrow pit rehabilitation, dust control, community grievance redress mechanism.'
    },
    {
      id: 'pers_8',
      name: 'Ato Dawit Tilahun',
      position: 'Occupational Health & Safety (OHS) Officer',
      category: 'Technical Support',
      assignmentDate: '2021-05-01',
      qualification: 'BSc OHS / Civil Eng, IOSH Certified',
      yearsExperience: 8,
      status: 'Active',
      manMonthsAllocated: 30,
      manMonthsInput: 28.0,
      contactPhone: '+251 91 890 1234',
      contactEmail: 'dawit.t@leaconsult.com',
      siteStation: 'Active Work Zones',
      remarks: 'PPE enforcement, site hazard inspection, safety toolbox talks, accident log.'
    },
    {
      id: 'pers_9',
      name: 'Ato Fikadu Worku',
      position: 'Senior Inspector of Works (Road & Earthwork)',
      category: 'Sub-Professional',
      assignmentDate: '2021-02-10',
      qualification: 'Advanced Diploma in Road Construction',
      yearsExperience: 14,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 34.0,
      contactPhone: '+251 91 901 2345',
      contactEmail: 'fikadu.w@leaconsult.com',
      siteStation: 'Section 2 (KM 35-65)',
      remarks: 'Continuous day-to-day site inspection, layer spreading and compaction witnessing.'
    },
    {
      id: 'pers_10',
      name: 'Ato Tesfaye Assefa',
      position: 'Senior Materials Lab Technician',
      category: 'Technical Support',
      assignmentDate: '2021-02-15',
      qualification: 'Diploma in Civil / Material Technology',
      yearsExperience: 10,
      status: 'Active',
      manMonthsAllocated: 36,
      manMonthsInput: 34.0,
      contactPhone: '+251 91 012 3456',
      contactEmail: 'tesfaye.a@leaconsult.com',
      siteStation: 'Central Field Laboratory',
      remarks: 'FDT sand replacement tests, concrete cube crushing, gradation sieve analysis.'
    }
  ],
  invoices: [
    {
      id: 'cinv_1',
      invoiceNo: 'CON-INV-01',
      billingPeriod: 'Nov 2025',
      submissionDate: '2025-12-05',
      certificationDate: '2025-12-20',
      paymentDate: '2026-01-15',
      grossAmountEtb: 1850000.00,
      advanceDeductionEtb: 185000.00,
      taxDeductionEtb: 92500.00,
      netAmountEtb: 1572500.00,
      foreignCurrencyAmount: 25000.00,
      foreignCurrencyCode: 'USD',
      status: 'Paid',
      paymentReference: 'CBE-FT-20260115-0982',
      remarks: 'Fee remuneration for key personnel & site operational reimbursable expenses.',
      attachmentName: 'Consultant_Invoice_01_Signed.pdf'
    },
    {
      id: 'cinv_2',
      invoiceNo: 'CON-INV-02',
      billingPeriod: 'Dec 2025',
      submissionDate: '2026-01-08',
      certificationDate: '2026-01-22',
      paymentDate: '2026-02-10',
      grossAmountEtb: 1920000.00,
      advanceDeductionEtb: 192000.00,
      taxDeductionEtb: 96000.00,
      netAmountEtb: 1632000.00,
      foreignCurrencyAmount: 26000.00,
      foreignCurrencyCode: 'USD',
      status: 'Paid',
      paymentReference: 'CBE-FT-20260210-4412',
      remarks: 'Monthly staff man-months billing, field transport, and laboratory operational costs.',
      attachmentName: 'Consultant_Invoice_02_Signed.pdf'
    },
    {
      id: 'cinv_3',
      invoiceNo: 'CON-INV-03',
      billingPeriod: 'Jan 2026',
      submissionDate: '2026-02-05',
      certificationDate: '2026-02-18',
      paymentDate: '2026-03-02',
      grossAmountEtb: 1880000.00,
      advanceDeductionEtb: 188000.00,
      taxDeductionEtb: 94000.00,
      netAmountEtb: 1598000.00,
      foreignCurrencyAmount: 25500.00,
      foreignCurrencyCode: 'USD',
      status: 'Paid',
      paymentReference: 'CBE-FT-20260302-8819',
      remarks: 'Certified by Client PMO. Full payment executed via Commercial Bank of Ethiopia.',
      attachmentName: 'Consultant_Invoice_03_Signed.pdf'
    },
    {
      id: 'cinv_4',
      invoiceNo: 'CON-INV-04',
      billingPeriod: 'Feb 2026',
      submissionDate: '2026-03-05',
      certificationDate: '2026-03-20',
      grossAmountEtb: 1950000.00,
      advanceDeductionEtb: 195000.00,
      taxDeductionEtb: 97500.00,
      netAmountEtb: 1657500.00,
      foreignCurrencyAmount: 27000.00,
      foreignCurrencyCode: 'USD',
      status: 'Certified',
      paymentReference: 'ERA-PV-20260320-77',
      remarks: 'Certified by ERA Project Management Directorate; awaiting Ministry budget disbursement.',
      attachmentName: 'Consultant_Invoice_04_Certified.pdf'
    },
    {
      id: 'cinv_5',
      invoiceNo: 'CON-INV-05 (Draft)',
      billingPeriod: 'May 2026',
      submissionDate: '2026-05-28',
      grossAmountEtb: 1890000.00,
      advanceDeductionEtb: 189000.00,
      taxDeductionEtb: 94500.00,
      netAmountEtb: 1606500.00,
      foreignCurrencyAmount: 25000.00,
      foreignCurrencyCode: 'USD',
      status: 'Submitted',
      remarks: 'Submitted for Resident Engineer and PMO review.',
      attachmentName: 'Consultant_Invoice_05_Submission.pdf'
    }
  ],
  previousConsultants: [
    {
      id: 'prev_cons_1',
      firmName: 'Net Consulting Engineers PLC in JV with Core Consulting Ltd',
      associationType: 'Joint Venture (JV)',
      jvPartners: 'Net Consulting Engineers (Lead) & Core Consulting Ltd (Member)',
      contractRefNo: 'ERA/SC/DGM-MM/PREV/2018',
      commencementDate: '2018-06-15',
      originalCompletionDate: '2020-06-14',
      handoverDate: '2020-12-28',
      transitionReason: 'Completion of Initial Supervision Phase & Joint Venture Contract Restructuring',
      reasonForTransition: 'Scheduled contract phase transition and re-procurement under revised ERA framework.',
      transitionNotes: 'All design review dossiers, benchmark surveys, and Phase 1 inspection logs handed over successfully to incoming consultant.',
      originalFeeEtb: 34500000.00,
      revisedFeeEtb: 38200000.00,
      totalInvoicedEtb: 38200000.00,
      totalPaidEtb: 38200000.00,
      residentEngineerName: 'Eng. Kassa Hailemariam (PE, MSc)',
      residentEngineerPhone: '+251 91 123 4455',
      residentEngineerEmail: 'kassa.h@netconsult.et',
      siteOfficeLocation: 'Daye Site Camp Section 1',
      scopeOfServices: 'Phase 1 Construction Supervision, ROW alignment clearance, centerline pegging, and material source exploration.',
      archivedAt: '2020-12-29T10:00:00.000Z',
      archivedBy: 'cpm_admin',
      performanceRating: 'Outstanding',
      officialGrade: 'A',
      evaluationScore: 92.4,
      slaComplianceRatePct: 94.5,
      evaluationSummary: {
        slaScore: 94.5,
        staffingScore: 90.0,
        ipcScore: 95.0,
        contractAdminScore: 91.0,
        qualityScore: 91.5,
        totalWeightedScore: 92.4,
        grade: 'A',
        avgTurnaroundDays: 4.2,
        submittalsCount: 148,
        onTimePct: 94.5
      }
    }
  ]
});

export const getDefaultMonthlyGradingRecords = (): MonthlyGradingRecord[] => [
  {
    id: 'mgrad_2026_09',
    month: '2026-09',
    monthName: 'September 2026',
    recordedDate: '2026-09-12',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Approved',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.75,
    contractorActualMonthly: 2.28,
    contractorPlanCumulative: 65.00,
    contractorActualCumulative: 27.29,
    contractorVariance: -0.47,
    contractorSpi: 0.83,
    contractorScore: 78.4,
    contractorGrade: 'C',
    contractorStanding: 'Fair / Marginal Progress — Earthworks & Subbase Acceleration Required',
    contractorRemarks: 'Quarry production steady; subgrade compaction lagging along Km 15-22 due to utility clearance delays.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 85.0,
    consultantFiveDimScore: 81.5,
    consultantOverallScore: 83.3,
    consultantGrade: 'B',
    consultantStanding: 'Satisfactory / Standard Standing',
    consultantOnTimeRate: 88.5,
    consultantAvgRfiDays: 5.8,
    consultantRemarks: '32 submittals reviewed on-time; RFI turnaround maintained within 6 days.',
    notes: 'Joint audit finalized during monthly site coordination meeting with ERA PMO.'
  },
  {
    id: 'mgrad_2026_08',
    month: '2026-08',
    monthName: 'August 2026',
    recordedDate: '2026-08-31',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Finalized',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.50,
    contractorActualMonthly: 2.15,
    contractorPlanCumulative: 62.25,
    contractorActualCumulative: 25.01,
    contractorVariance: -0.35,
    contractorSpi: 0.86,
    contractorScore: 81.2,
    contractorGrade: 'B',
    contractorStanding: 'Satisfactory / Compliant with Minor Delays',
    contractorRemarks: 'Intermittent rains impacted earthworks haulage; concrete culverts advanced according to revised schedule.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 83.5,
    consultantFiveDimScore: 80.0,
    consultantOverallScore: 81.8,
    consultantGrade: 'B',
    consultantStanding: 'Satisfactory / Standard Standing',
    consultantOnTimeRate: 85.0,
    consultantAvgRfiDays: 6.2,
    consultantRemarks: 'Material approval logs cleared with minor backlog in price adjustment verification.',
    notes: 'Regular monthly performance audit endorsed by ERA PMO.'
  },
  {
    id: 'mgrad_2026_07',
    month: '2026-07',
    monthName: 'July 2026',
    recordedDate: '2026-07-31',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Finalized',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.40,
    contractorActualMonthly: 1.95,
    contractorPlanCumulative: 59.75,
    contractorActualCumulative: 22.86,
    contractorVariance: -0.45,
    contractorSpi: 0.81,
    contractorScore: 76.5,
    contractorGrade: 'C',
    contractorStanding: 'Fair / Marginal Progress — Peak Rainfall Disruption',
    contractorRemarks: 'Heavy seasonal rain halted open cut excavation; workforce shifted to drainage structures and precast fabrication.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 80.0,
    consultantFiveDimScore: 79.2,
    consultantOverallScore: 79.6,
    consultantGrade: 'C',
    consultantStanding: 'Needs Improvement / Formal Notice',
    consultantOnTimeRate: 82.0,
    consultantAvgRfiDays: 7.5,
    consultantRemarks: 'Delays noted in design review comment closure for major bridge pier foundations.',
    notes: 'Interim remediation directive issued to consultant under Clause 3.1.'
  },
  {
    id: 'mgrad_2026_06',
    month: '2026-06',
    monthName: 'June 2026',
    recordedDate: '2026-06-30',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Finalized',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.30,
    contractorActualMonthly: 2.10,
    contractorPlanCumulative: 57.35,
    contractorActualCumulative: 20.91,
    contractorVariance: -0.20,
    contractorSpi: 0.91,
    contractorScore: 84.8,
    contractorGrade: 'B',
    contractorStanding: 'Satisfactory / Strong Aggregate Production',
    contractorRemarks: 'Second crusher plant commissioned; aggregate base course stockpile exceeded monthly milestone.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 86.2,
    consultantFiveDimScore: 82.4,
    consultantOverallScore: 84.3,
    consultantGrade: 'B',
    consultantStanding: 'Satisfactory / Standard Standing',
    consultantOnTimeRate: 89.0,
    consultantAvgRfiDays: 5.4,
    consultantRemarks: 'Independent lab quality verification and batching plant calibrations certified.',
    notes: 'Satisfactory score verified by CPMP Directorate.'
  },
  {
    id: 'mgrad_2026_05',
    month: '2026-05',
    monthName: 'May 2026',
    recordedDate: '2026-05-31',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Finalized',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.20,
    contractorActualMonthly: 1.80,
    contractorPlanCumulative: 55.05,
    contractorActualCumulative: 18.81,
    contractorVariance: -0.40,
    contractorSpi: 0.82,
    contractorScore: 77.0,
    contractorGrade: 'C',
    contractorStanding: 'Fair / Marginal Progress',
    contractorRemarks: 'Bitumen delivery delayed at port customs; earthworks prioritized.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 82.0,
    consultantFiveDimScore: 78.5,
    consultantOverallScore: 80.3,
    consultantGrade: 'B',
    consultantStanding: 'Satisfactory / Standard Standing',
    consultantOnTimeRate: 84.5,
    consultantAvgRfiDays: 6.5,
    consultantRemarks: 'IPC No. 4 draft certification conducted with minor deductions.',
    notes: 'Certified by Resident Engineer.'
  },
  {
    id: 'mgrad_2026_04',
    month: '2026-04',
    monthName: 'April 2026',
    recordedDate: '2026-04-30',
    recordedBy: 'ErsidoAbayneh@gmail.com',
    status: 'Finalized',
    contractorName: 'China Tisiju Civil Engineering Group',
    contractorPlanMonthly: 2.00,
    contractorActualMonthly: 1.90,
    contractorPlanCumulative: 52.85,
    contractorActualCumulative: 17.01,
    contractorVariance: -0.10,
    contractorSpi: 0.95,
    contractorScore: 88.5,
    contractorGrade: 'B',
    contractorStanding: 'Satisfactory / Mobilization Complete',
    contractorRemarks: 'Key plant mobilized and full workforce deployed across 3 active work fronts.',
    consultantName: 'LEA Associates South Asia JV',
    residentEngineer: 'Eng. Dawit Hailu',
    consultantSlaTurnaroundScore: 88.0,
    consultantFiveDimScore: 84.0,
    consultantOverallScore: 86.0,
    consultantGrade: 'B',
    consultantStanding: 'Satisfactory / Standard Standing',
    consultantOnTimeRate: 91.0,
    consultantAvgRfiDays: 5.0,
    consultantRemarks: 'Prompt review of contractor method statements and baseline quarry permits.',
    notes: 'Full quarterly review report submitted to ERA Headquarters.'
  }
];

export function parseMonthToYyyyMm(periodStr?: string): string {
  if (!periodStr) return '';
  const trimmed = periodStr.trim();

  // If already standard ISO 'YYYY-MM' or 'YYYY-MM-DD'
  if (/^\d{4}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 7);
  }

  // Handle textual format like 'Dec-20', 'Dec-2020', 'Dec 20', 'December 2020', 'Feb-26'
  const monthMap: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  const match = trimmed.match(/^([a-zA-Z]+)[-/\s]+(\d{2,4})/);
  if (match) {
    const monthKey = match[1].slice(0, 3).toLowerCase();
    const mm = monthMap[monthKey] || '01';
    let yStr = match[2];
    if (yStr.length === 2) {
      yStr = '20' + yStr;
    }
    return `${yStr}-${mm}`;
  }

  // Ethiopian month mapping (approximate calendar mapping for comparison and sequencing)
  const ethMonthMap: Record<string, string> = {
    meskerem: '09', maskaram: '09',
    tikimt: '10', teqemt: '10',
    hidar: '11', hedar: '11',
    tahsas: '12', tahisas: '12',
    tir: '01', ter: '01',
    yakatit: '02', yekatit: '02',
    megabit: '03', megabyt: '03',
    miazia: '04', miyazya: '04',
    ginbot: '05', genbot: '05',
    sene: '06', sane: '06',
    hamle: '07', hamile: '07',
    nehase: '08', nahase: '08',
    pagume: '09', pagumen: '09'
  };

  const ethMatch = trimmed.match(/^([a-zA-Z]+)\s*(\d{4})?/);
  if (ethMatch) {
    const key = ethMatch[1].toLowerCase();
    if (ethMonthMap[key]) {
      const mm = ethMonthMap[key];
      const ethYear = ethMatch[2] ? parseInt(ethMatch[2], 10) : 2017;
      // Convert EFY to Gregorian approximate year
      const gregYear = mm >= '09' ? ethYear + 7 : ethYear + 8;
      return `${gregYear}-${mm}`;
    }
  }

  return trimmed.slice(0, 7);
}

export function isMonthAboveCurrentMonth(periodStr?: string, recordedDate?: string): boolean {
  if (!periodStr && !recordedDate) return false;
  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  
  const parsedYm = parseMonthToYyyyMm(periodStr) || parseMonthToYyyyMm(recordedDate);
  if (parsedYm && /^\d{4}-\d{2}$/.test(parsedYm)) {
    return parsedYm > currentYm;
  }
  return false;
}

export function isCurrentMonth(periodStr?: string, recordedDate?: string): boolean {
  if (!periodStr && !recordedDate) return false;
  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const parsedYm = parseMonthToYyyyMm(periodStr) || parseMonthToYyyyMm(recordedDate);
  if (parsedYm && /^\d{4}-\d{2}$/.test(parsedYm)) {
    return parsedYm === currentYm;
  }
  return false;
}

export function matchCanonicalKpiPeriod(project: Project, periodStr?: string): { exactPeriodName: string; parsedYm: string } | null {
  if (!periodStr || !project) return null;
  const targetYm = parseMonthToYyyyMm(periodStr);
  const targetClean = periodStr.toLowerCase().replace(/[^a-z0-9]/g, '');

  // 1. Check progressPlanHistory (Historical KPI records archived from Progress Comparison)
  if (project.progressPlanHistory && project.progressPlanHistory.length > 0) {
    for (const h of project.progressPlanHistory) {
      if (!h.monthLabel) continue;
      const hYm = parseMonthToYyyyMm(h.monthLabel);
      const hClean = h.monthLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (h.monthLabel === periodStr || (targetYm && hYm && targetYm === hYm) || (hClean && targetClean && (targetClean.includes(hClean) || hClean.includes(targetClean)))) {
        return { exactPeriodName: h.monthLabel, parsedYm: hYm || targetYm };
      }
    }
  }

  // 2. Check monthly progress array (S-Curve periods)
  if (project.monthly && project.monthly.length > 0) {
    for (const m of project.monthly) {
      if (!m.month) continue;
      const mYm = parseMonthToYyyyMm(m.month);
      const mClean = m.month.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (m.month === periodStr || (targetYm && mYm && targetYm === mYm) || (mClean && targetClean && (targetClean.includes(mClean) || mClean.includes(targetClean)))) {
        return { exactPeriodName: m.month, parsedYm: mYm || targetYm };
      }
    }
  }

  // 3. Check progressPlanLabels (Current period label)
  if (project.progressPlanLabels?.monthLabel) {
    const lbl = project.progressPlanLabels.monthLabel;
    const lYm = parseMonthToYyyyMm(lbl);
    const lClean = lbl.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lbl === periodStr || (targetYm && lYm && targetYm === lYm) || (lClean && targetClean && (targetClean.includes(lClean) || lClean.includes(targetClean)))) {
      return { exactPeriodName: lbl, parsedYm: lYm || targetYm };
    }
  }

  return null;
}

export function compareMonthsDesc(monthA?: string, monthB?: string, dateA?: string, dateB?: string): number {
  const ymA = parseMonthToYyyyMm(monthA || dateA || '') || monthA || dateA || '';
  const ymB = parseMonthToYyyyMm(monthB || dateB || '') || monthB || dateB || '';
  
  if (ymA && ymB && ymA !== ymB) {
    return ymB.localeCompare(ymA);
  }
  
  const rawDateA = dateA || monthA || '';
  const rawDateB = dateB || monthB || '';
  return rawDateB.localeCompare(rawDateA);
}

export interface ConsultantTenureResolution {
  isHistorical: boolean;
  isBeforeAssignmentDate: boolean;
  tenureId: string;
  firmName: string;
  residentEngineer: string;
  assignmentDate: string;
  handoverDate?: string;
  officialGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  overallScore: number;
  slaScore: number;
  fiveDimScore: number;
  standing: string;
  transitionReason?: string;
  associationType?: string;
}

export function resolveConsultantForPeriod(project: Project, periodStr?: string): ConsultantTenureResolution {
  if (!project) {
    return {
      isHistorical: false,
      isBeforeAssignmentDate: false,
      tenureId: 'current',
      firmName: 'Supervision Consultant',
      residentEngineer: 'Resident Engineer',
      assignmentDate: '2020-12-29',
      officialGrade: 'B',
      overallScore: 84.0,
      slaScore: 88.0,
      fiveDimScore: 82.0,
      standing: 'Satisfactory / Standard Standing'
    };
  }

  const activeFirmName = project.supervisionConsultant?.firmName || project.consultant || 'Supervision Consultant';
  const activeCommencementDate = project.supervisionConsultant?.commencementDate || project.startDate || '2020-12-29';
  const activeRE = project.supervisionConsultant?.residentEngineerName ||
    project.supervisionConsultant?.personnel?.find(p => p.position?.toLowerCase().includes('resident'))?.name ||
    'Resident Engineer';
  const previousConsultants = project.supervisionConsultant?.previousConsultants || [];

  if (!periodStr) {
    return {
      isHistorical: false,
      isBeforeAssignmentDate: false,
      tenureId: 'current',
      firmName: activeFirmName,
      residentEngineer: activeRE,
      assignmentDate: activeCommencementDate,
      handoverDate: undefined,
      officialGrade: 'B',
      overallScore: 84.0,
      slaScore: 88.0,
      fiveDimScore: 82.0,
      standing: 'Satisfactory / Standard Standing'
    };
  }

  const normPeriod = parseMonthToYyyyMm(periodStr); // e.g., '2021-04'
  const activeStartNorm = parseMonthToYyyyMm(activeCommencementDate); // e.g., '2022-05'

  // Check if period is strictly before the active consultant's assignment date
  const isBeforeActive = Boolean(activeStartNorm && normPeriod && normPeriod < activeStartNorm);

  if (isBeforeActive && previousConsultants.length > 0) {
    // 1. Check exact match in previousConsultants tenures
    for (const prev of previousConsultants) {
      const prevStart = parseMonthToYyyyMm(prev.commencementDate);
      const prevEnd = parseMonthToYyyyMm(prev.handoverDate);

      if (prevStart && prevEnd && normPeriod >= prevStart && normPeriod <= prevEnd) {
        return {
          isHistorical: true,
          isBeforeAssignmentDate: true,
          tenureId: prev.id,
          firmName: prev.firmName,
          residentEngineer: prev.residentEngineerName || 'Resident Engineer',
          assignmentDate: prev.commencementDate,
          handoverDate: prev.handoverDate,
          officialGrade: (prev.officialGrade || 'A') as 'A' | 'B' | 'C' | 'D' | 'F',
          overallScore: typeof prev.evaluationScore === 'number' ? prev.evaluationScore : (prev.evaluationSummary?.totalWeightedScore || 90.0),
          slaScore: typeof prev.slaComplianceRatePct === 'number' ? prev.slaComplianceRatePct : (prev.evaluationSummary?.slaScore || 92.0),
          fiveDimScore: prev.evaluationSummary?.qualityScore || 88.0,
          standing: prev.performanceRating ? `${prev.performanceRating} (Archived Predecessor)` : 'Archived Predecessor Standing',
          transitionReason: prev.transitionReason,
          associationType: prev.associationType
        };
      }
    }

    // 2. If no exact interval match, pick the predecessor closest to the period
    const sortedPrevs = [...previousConsultants].sort((a, b) => 
      (b.handoverDate || b.commencementDate || '').localeCompare(a.handoverDate || a.commencementDate || '')
    );
    const closestPrev = sortedPrevs[0];
    if (closestPrev) {
      return {
        isHistorical: true,
        isBeforeAssignmentDate: true,
        tenureId: closestPrev.id,
        firmName: closestPrev.firmName,
        residentEngineer: closestPrev.residentEngineerName || 'Resident Engineer',
        assignmentDate: closestPrev.commencementDate,
        handoverDate: closestPrev.handoverDate,
        officialGrade: (closestPrev.officialGrade || 'A') as 'A' | 'B' | 'C' | 'D' | 'F',
        overallScore: typeof closestPrev.evaluationScore === 'number' ? closestPrev.evaluationScore : (closestPrev.evaluationSummary?.totalWeightedScore || 90.0),
        slaScore: typeof closestPrev.slaComplianceRatePct === 'number' ? closestPrev.slaComplianceRatePct : (closestPrev.evaluationSummary?.slaScore || 92.0),
        fiveDimScore: closestPrev.evaluationSummary?.qualityScore || 88.0,
        standing: closestPrev.performanceRating ? `${closestPrev.performanceRating} (Archived Predecessor)` : 'Archived Predecessor Standing',
        transitionReason: closestPrev.transitionReason,
        associationType: closestPrev.associationType
      };
    }
  }

  // Active consultant - check saved monthly evaluation for this month first, then fall back to live evaluation matrix
  const savedMonthlyEval = normPeriod ? project.supervisionConsultant?.monthlyEvaluations?.[normPeriod] : undefined;
  const activeEval = getProjectConsultantEvaluation(project);
  const consThresholds = project.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS;
  const evalScore = typeof savedMonthlyEval?.overallScore === 'number'
    ? savedMonthlyEval.overallScore
    : (activeEval.compositeScore ?? activeEval.overallScore ?? 84.0);
  const matchedConsGrade = getConsultantEvalGradeFromScore(evalScore, consThresholds);

  return {
    isHistorical: false,
    isBeforeAssignmentDate: isBeforeActive,
    tenureId: 'current',
    firmName: activeEval.firmName || activeFirmName,
    residentEngineer: activeEval.residentEngineer || activeRE,
    assignmentDate: activeCommencementDate,
    handoverDate: undefined,
    officialGrade: (matchedConsGrade.grade || activeEval.officialGrade || 'B') as 'A' | 'B' | 'C' | 'D' | 'F',
    overallScore: evalScore,
    slaScore: typeof savedMonthlyEval?.slaTurnaroundScore === 'number' ? savedMonthlyEval.slaTurnaroundScore : (activeEval.slaTurnaroundScore ?? 88.0),
    fiveDimScore: typeof savedMonthlyEval?.fiveDimScore === 'number' ? savedMonthlyEval.fiveDimScore : (activeEval.fiveDimScore ?? 82.0),
    standing: savedMonthlyEval?.officialStanding || savedMonthlyEval?.standing || matchedConsGrade.standing || activeEval.officialStanding || 'Satisfactory / Standard Standing'
  };
}

function ensureUniqueGradingRecords(records: MonthlyGradingRecord[]): MonthlyGradingRecord[] {
  const seenMonths = new Set<string>();
  const seenIds = new Set<string>();
  const result: MonthlyGradingRecord[] = [];

  for (const r of records) {
    if (!r) continue;
    const mKey = (r.month || r.monthName || '').trim().toLowerCase();
    if (mKey && seenMonths.has(mKey)) {
      continue;
    }
    if (mKey) {
      seenMonths.add(mKey);
    }

    let baseId = r.id || `mgrad_${(r.month || 'm').replace(/[^a-zA-Z0-9]/g, '_')}`;
    let uniqueId = baseId;
    let counter = 1;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}_${counter}`;
      counter++;
    }
    seenIds.add(uniqueId);

    result.push({
      ...r,
      id: uniqueId
    });
  }

  return result.sort((a, b) => compareMonthsDesc(a.month, b.month, a.recordedDate, b.recordedDate));
}

export function resolveProjectMonthlyGrading(project: Project): MonthlyGradingRecord[] {
  if (!project) return [];

  const contractorName = project.contractor || 'Assigned Contractor';

  // 1. If the project already has explicit monthly grading records, format and return them strictly reflecting this project's metadata
  if (project.monthlyGradingRecords && project.monthlyGradingRecords.length > 0) {
    // Strictly filter out any record for future months above current month
    const validRecords = project.monthlyGradingRecords.filter(r => !isMonthAboveCurrentMonth(r.month, r.recordedDate));

    const formatted = validRecords.map(r => {
      // Crosscheck month name against Historical KPI performance reading table
      const canonicalMatch = matchCanonicalKpiPeriod(project, r.month || r.monthName);
      const exactMonthName = canonicalMatch ? canonicalMatch.exactPeriodName : (r.monthName || r.month);
      const exactMonth = canonicalMatch ? canonicalMatch.exactPeriodName : (r.month || r.monthName);

      const consInfo = resolveConsultantForPeriod(project, r.month || r.recordedDate);

      const isCurr = isCurrentMonth(r.month || r.monthName, r.recordedDate);
      const contractorPlanMonthly = typeof r.contractorPlanMonthly === 'number' ? r.contractorPlanMonthly : 0;
      const contractorActualMonthly = typeof r.contractorActualMonthly === 'number' ? r.contractorActualMonthly : 0;
      const contractorPlanCumulative = typeof r.contractorPlanCumulative === 'number' ? r.contractorPlanCumulative : contractorPlanMonthly;
      const contractorActualCumulative = typeof r.contractorActualCumulative === 'number' ? r.contractorActualCumulative : contractorActualMonthly;
      const contractorVariance = typeof r.contractorVariance === 'number' ? r.contractorVariance : Number((contractorActualMonthly - contractorPlanMonthly).toFixed(2));
      const contractorSpi = typeof r.contractorSpi === 'number' ? r.contractorSpi : (contractorPlanMonthly > 0 ? Number((contractorActualMonthly / contractorPlanMonthly).toFixed(2)) : 1.0);
      const contractorScore = typeof r.contractorScore === 'number' ? r.contractorScore : 80;

      // Frozen / locked records retain their snapshotted consultant scores; open or historical unresolved records sync with resolution
      const isRecordLocked = Boolean(
        !r.unlockedOverride && (r.isLocked || r.approvedByDirectorate || r.status === 'Approved')
      );
      const isActiveConsultant = !consInfo.isHistorical;
      const shouldUseLiveMatrix = !isRecordLocked && (isActiveConsultant || isCurr);
      const consultantSlaTurnaroundScore = shouldUseLiveMatrix
        ? consInfo.slaScore
        : (typeof r.consultantSlaTurnaroundScore === 'number' ? r.consultantSlaTurnaroundScore : consInfo.slaScore);
      const consultantFiveDimScore = shouldUseLiveMatrix
        ? consInfo.fiveDimScore
        : (typeof r.consultantFiveDimScore === 'number' ? r.consultantFiveDimScore : consInfo.fiveDimScore);
      const consultantOverallScore = shouldUseLiveMatrix
        ? consInfo.overallScore
        : (typeof r.consultantOverallScore === 'number' ? r.consultantOverallScore : consInfo.overallScore);
      const consultantGrade = shouldUseLiveMatrix
        ? consInfo.officialGrade
        : (r.consultantGrade || consInfo.officialGrade);
      const consultantStanding = shouldUseLiveMatrix
        ? consInfo.standing
        : (r.consultantStanding || consInfo.standing);

      const consThresholds = project.supervisionConsultant?.customGradeThresholds || DEFAULT_GRADE_THRESHOLDS;
      const normalizedContractorGrade = getContractorEvalGradeFromScore(contractorScore);
      const normalizedConsultantMeta = getConsultantEvalGradeFromScore(consultantOverallScore, consThresholds);

      return {
        ...r,
        month: exactMonth,
        monthName: exactMonthName,
        status: isRecordLocked
          ? 'Approved'
          : (r.status === 'Approved' || r.status === 'Finalized' ? 'Provisional' : (r.status || 'Provisional')),
        contractorName: r.contractorName || contractorName,
        consultantName: r.consultantName || consInfo.firmName,
        residentEngineer: r.residentEngineer || consInfo.residentEngineer,
        consultantTenureId: r.consultantTenureId || consInfo.tenureId,
        isHistoricalConsultant: r.isHistoricalConsultant !== undefined ? r.isHistoricalConsultant : consInfo.isHistorical,
        consultantAssignmentDate: r.consultantAssignmentDate || consInfo.assignmentDate,
        consultantHandoverDate: r.consultantHandoverDate || consInfo.handoverDate,
        contractorPlanMonthly,
        contractorActualMonthly,
        contractorPlanCumulative,
        contractorActualCumulative,
        contractorVariance,
        contractorSpi,
        contractorScore,
        contractorGrade: normalizedContractorGrade,
        contractorStanding: isCurr ? 'Open / Provisional (Pending Month-End Finalization)' : getContractorEvalStandingFromScore(contractorScore),
        consultantSlaTurnaroundScore,
        consultantFiveDimScore,
        consultantOverallScore,
        consultantGrade: shouldUseLiveMatrix ? consInfo.officialGrade : normalizedConsultantMeta.grade,
        consultantStanding: shouldUseLiveMatrix ? consInfo.standing : normalizedConsultantMeta.standing,
        consultantOnTimeRate: typeof r.consultantOnTimeRate === 'number' ? r.consultantOnTimeRate : consultantSlaTurnaroundScore,
        consultantAvgRfiDays: typeof r.consultantAvgRfiDays === 'number' ? r.consultantAvgRfiDays : 5.5,
        notes: r.notes || `Specific project audit cycle: ${project.name} (${project.id})`
      };
    });

    if (formatted.length > 0) {
      return ensureUniqueGradingRecords(formatted);
    }
  }

  // 2. Check if the project has archived progressPlanHistory (exact source of Historical KPI performance table)
  if (project.progressPlanHistory && project.progressPlanHistory.length > 0) {
    const validHistory = project.progressPlanHistory.filter(h => !isMonthAboveCurrentMonth(h.monthLabel));
    
    if (validHistory.length > 0) {
      const generated: MonthlyGradingRecord[] = validHistory.map(h => {
        const consInfo = resolveConsultantForPeriod(project, h.monthLabel);
        const planMonthly = typeof h.eraMonth === 'number' ? h.eraMonth : (typeof h.contractorMonth === 'number' ? h.contractorMonth : 0);
        const actualMonthly = typeof h.actualMonth === 'number' ? h.actualMonth : 0;
        const cumPlan = typeof h.eraTodate === 'number' ? h.eraTodate : (typeof h.contractorTodate === 'number' ? h.contractorTodate : planMonthly);
        const cumActual = typeof h.actualTodate === 'number' ? h.actualTodate : actualMonthly;
        const variance = Number((actualMonthly - planMonthly).toFixed(2));
        const spi = planMonthly > 0 ? Number((actualMonthly / planMonthly).toFixed(2)) : 1.0;

        let score = 80;
        if (spi >= 1.1) score = 95;
        else if (spi >= 1.0) score = 90;
        else if (spi >= 0.9) score = 82;
        else if (spi >= 0.75) score = 72;
        else score = Math.max(40, Number((60 - (0.75 - spi) * 40).toFixed(1)));

        const grade: 'A' | 'B' | 'C' | 'D' | 'F' = getContractorEvalGradeFromScore(score);
        const isCurr = isCurrentMonth(h.monthLabel);
        const standing = isCurr ? 'Open / Provisional (Pending Month-End Finalization)' : getContractorEvalStandingFromScore(score);

        return {
          id: `mgrad_${project.id}_${h.id || (h.monthLabel || 'm').replace(/[^a-zA-Z0-9]/g, '_')}`,
          month: h.monthLabel,
          monthName: h.monthLabel,
          recordedDate: new Date().toISOString().slice(0, 10),
          recordedBy: project.client || 'ERA Engineer',
          status: 'Provisional',
          contractorName,
          contractorPlanMonthly: planMonthly,
          contractorActualMonthly: actualMonthly,
          contractorPlanCumulative: cumPlan,
          contractorActualCumulative: cumActual,
          contractorVariance: variance,
          contractorSpi: spi,
          contractorScore: score,
          contractorGrade: grade,
          contractorStanding: standing,
          contractorRemarks: isCurr
            ? `Current active month execution remains open. Contractor progress and grade are provisional until month-end cut-off.`
            : (actualMonthly >= planMonthly 
                ? `Monthly execution milestone reached on schedule for ${project.name}.`
                : `Physical output lag recorded against target work program for ${project.name}.`),
          consultantName: consInfo.firmName,
          residentEngineer: consInfo.residentEngineer,
          consultantTenureId: consInfo.tenureId,
          isHistoricalConsultant: consInfo.isHistorical,
          consultantAssignmentDate: consInfo.assignmentDate,
          consultantHandoverDate: consInfo.handoverDate,
          consultantSlaTurnaroundScore: consInfo.slaScore,
          consultantFiveDimScore: consInfo.fiveDimScore,
          consultantOverallScore: consInfo.overallScore,
          consultantGrade: consInfo.officialGrade,
          consultantStanding: consInfo.standing,
          consultantOnTimeRate: consInfo.slaScore,
          consultantAvgRfiDays: 5.5,
          consultantRemarks: consInfo.isHistorical 
            ? `Historical supervisory sign-offs and Phase handover dossier certified for ${project.name}.`
            : `Supervisory quality audit and submittal reviews completed for ${project.name}.`,
          notes: `Historical KPI aligned audit cycle: ${h.monthLabel} (${project.id})`
        };
      });

      return ensureUniqueGradingRecords(generated);
    }
  }

  // 3. Check if the specific project has monthly progress records in project.monthly
  const monthlyList = project.monthly || [];
  const activeMonths = monthlyList
    .filter(m => (Number(m.originalPlan || 0) > 0 || Number(m.revisedPlan || 0) > 0 || Number(m.actual || 0) > 0))
    .filter(m => !isMonthAboveCurrentMonth(m.month));

  if (activeMonths.length > 0) {
    let runningPlan = 0;
    let runningActual = 0;
    
    // Sort chronologically then build ledger
    const sorted = [...activeMonths].sort((a, b) => (a.month || '').localeCompare(b.month || ''));
    const generated: MonthlyGradingRecord[] = [];

    sorted.forEach((m) => {
      const consInfo = resolveConsultantForPeriod(project, m.month);

      const planMonthly = typeof m.revisedPlan === 'number' && m.revisedPlan > 0 ? m.revisedPlan : (typeof m.originalPlan === 'number' ? m.originalPlan : 0);
      const actualMonthly = typeof m.actual === 'number' ? m.actual : 0;
      runningPlan = Number((runningPlan + planMonthly).toFixed(2));
      runningActual = Number((runningActual + actualMonthly).toFixed(2));

      const variance = Number((actualMonthly - planMonthly).toFixed(2));
      const spi = planMonthly > 0 ? Number((actualMonthly / planMonthly).toFixed(2)) : 1.0;

      let score = 80;
      if (spi >= 1.1) score = 95;
      else if (spi >= 1.0) score = 90;
      else if (spi >= 0.9) score = 82;
      else if (spi >= 0.75) score = 72;
      else score = Math.max(40, Number((60 - (0.75 - spi) * 40).toFixed(1)));

      const grade: 'A' | 'B' | 'C' | 'D' | 'F' = getContractorEvalGradeFromScore(score);
      const isCurr = isCurrentMonth(m.month);
      const standing = isCurr ? 'Open / Provisional (Pending Month-End Finalization)' : getContractorEvalStandingFromScore(score);

      generated.push({
        id: `mgrad_${project.id}_${(m.month || 'm').replace(/[^a-zA-Z0-9]/g, '_')}`,
        month: m.month,
        monthName: m.month,
        recordedDate: new Date().toISOString().slice(0, 10),
        recordedBy: project.client || 'ERA Engineer',
        status: 'Provisional',
        contractorName,
        contractorPlanMonthly: planMonthly,
        contractorActualMonthly: actualMonthly,
        contractorPlanCumulative: runningPlan,
        contractorActualCumulative: runningActual,
        contractorVariance: variance,
        contractorSpi: spi,
        contractorScore: score,
        contractorGrade: grade,
        contractorStanding: standing,
        contractorRemarks: isCurr
          ? `Current active month execution remains open. Contractor progress and grade are provisional until month-end cut-off.`
          : (actualMonthly >= planMonthly 
              ? `Monthly execution milestone reached on schedule for ${project.name}.`
              : `Physical output lag recorded against target work program for ${project.name}.`),
        consultantName: consInfo.firmName,
        residentEngineer: consInfo.residentEngineer,
        consultantTenureId: consInfo.tenureId,
        isHistoricalConsultant: consInfo.isHistorical,
        consultantAssignmentDate: consInfo.assignmentDate,
        consultantHandoverDate: consInfo.handoverDate,
        consultantSlaTurnaroundScore: consInfo.slaScore,
        consultantFiveDimScore: consInfo.fiveDimScore,
        consultantOverallScore: consInfo.overallScore,
        consultantGrade: consInfo.officialGrade,
        consultantStanding: consInfo.standing,
        consultantOnTimeRate: consInfo.slaScore,
        consultantAvgRfiDays: 5.5,
        consultantRemarks: consInfo.isHistorical 
          ? `Historical supervisory sign-offs and Phase handover dossier certified for ${project.name}.`
          : `Supervisory quality audit and submittal reviews completed for ${project.name}.`,
        notes: `Audited cycle for ${project.name} (${project.id})`
      });
    });

    return ensureUniqueGradingRecords(generated);
  }

  // 4. If no explicit monthly history records exist yet, generate baseline cycles tailored specifically to this project
  const now = new Date();
  // The latest completed audit record is strictly the month before today (offsets 1, 2, 3)
  const baselineMonths = [1, 2, 3].map(offset => {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return {
      month: d.toISOString().slice(0, 7),
      monthName: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      offset
    };
  }).filter(b => !isMonthAboveCurrentMonth(b.month));

  const currentPhys = typeof project.physicalProgress === 'number' ? project.physicalProgress : 0;

  const baselineList: MonthlyGradingRecord[] = baselineMonths.map(({ month, monthName, offset }) => {
    const consInfo = resolveConsultantForPeriod(project, month);

    const planMonthly = Number(Math.max(0.5, (currentPhys / 6) + (offset === 0 ? 0.3 : 0)).toFixed(2));
    const actualMonthly = Number(Math.max(0.2, planMonthly * (offset === 1 ? 0.85 : 0.95)).toFixed(2));
    const cumPlan = Number(Math.max(planMonthly, currentPhys - (offset * 1.5)).toFixed(2));
    const cumActual = Number(Math.max(actualMonthly, currentPhys - (offset * 1.6)).toFixed(2));
    const variance = Number((actualMonthly - planMonthly).toFixed(2));
    const spi = planMonthly > 0 ? Number((actualMonthly / planMonthly).toFixed(2)) : 1.0;
    const score = spi >= 1.0 ? 88.0 : Math.max(50, Number((80 - (1 - spi) * 40).toFixed(1)));
    const grade: 'A' | 'B' | 'C' | 'D' | 'F' = getContractorEvalGradeFromScore(score);

    return {
      id: `mgrad_${project.id}_${month.replace('-', '_')}`,
      month: monthName,
      monthName: monthName,
      recordedDate: new Date(now.getFullYear(), now.getMonth() - offset, 28).toISOString().slice(0, 10),
      recordedBy: project.client || 'ERA Directorate',
      status: 'Provisional',
      contractorName,
      contractorPlanMonthly: planMonthly,
      contractorActualMonthly: actualMonthly,
      contractorPlanCumulative: cumPlan,
      contractorActualCumulative: cumActual,
      contractorVariance: variance,
      contractorSpi: spi,
      contractorScore: score,
      contractorGrade: grade,
      contractorStanding: getContractorEvalStandingFromScore(score),
      contractorRemarks: `Monthly progress audit logged for ${project.name}.`,
      consultantName: consInfo.firmName,
      residentEngineer: consInfo.residentEngineer,
      consultantTenureId: consInfo.tenureId,
      isHistoricalConsultant: consInfo.isHistorical,
      consultantAssignmentDate: consInfo.assignmentDate,
      consultantHandoverDate: consInfo.handoverDate,
      consultantSlaTurnaroundScore: consInfo.slaScore,
      consultantFiveDimScore: consInfo.fiveDimScore,
      consultantOverallScore: consInfo.overallScore,
      consultantGrade: consInfo.officialGrade,
      consultantStanding: consInfo.standing,
      consultantOnTimeRate: consInfo.slaScore,
      consultantAvgRfiDays: 5.5,
      consultantRemarks: `Supervision consultant oversight and inspection sign-offs completed for ${project.name}.`,
      notes: `Specific project audit cycle: ${project.name} (${project.id})`
    };
  });

  return ensureUniqueGradingRecords(baselineList);
}

export function defaultProjectTemplate(): Project {
  return {
    id: 'proj_default',
    name: "Daye-Girja-Melka Desta & Meleya-Mejo Spur",
    client: "Ethiopian Roads Administration",
    consultant: "LEA Associates South Asia JV in Association with SABA Engineering PLC",
    contractor: "China Wu Yi Co. Ltd",
    signDate: "2020-04-28",
    startDate: "2020-12-29",
    origDays: 1095,
    eotDays: 730,
    interimEotDays: 0,
    dlpDays: 365,
    variation: 72163600.00, // In Birr (as-is number format with two decimal places)
    origAmount: 1555.70816788, // In Millions
    lengthKm: 65,
    spurRoadLengthKm: 8.8,
    classification: "DS-4",
    contractType: "DBB",
    programDirectorate: "Southern",
    pmo: "PMO 1",
    regionalState: "Sidama",
    physicalProgress: 40.73,
    provisionalSum: 6700000,
    progressPlanLabels: { monthLabel: 'Feb 2026', quarterLabel: 'Feb-Apr 2026', efyLabel: '2018' },
    images: [],
    rowMetrics: [
      { name: 'Project Length', value: 65.00, unit: 'Km' },
      { name: 'ROW Request By Contractor', value: 61.42, unit: 'Km' },
      { name: 'Properties identified, measured, evaluated', value: 60.56, unit: 'Km' },
      { name: 'Document Sent ERA for Compensation', value: 51.30, unit: 'Km' },
      { name: 'ROW Obstruction free Section', value: 43.23, unit: 'Km' },
      { name: 'Compensation Paid by ERA', value: 43.33, unit: 'Km' },
      { name: 'Unpaid Section', value: 17.23, unit: 'Km' },
      { name: 'Material Source Requested (No)', value: 6, unit: 'No.' },
      { name: 'Material Source Handedover (No)', value: 5, unit: 'No.' },
      { name: 'Electric Pole Removal Requested (No)', value: 12, unit: 'No.' },
      { name: 'Electric Pole Removal Handedover (No)', value: 8, unit: 'No.' }
    ],
    rowCompensation: [
      { id: 'comp_1', woreda: 'Daye Woreda', affectedPaps: 120, compensationRequired: 15.40, compensationPaid: 15.40, unpaidBalance: 0.00, status: 'Fully Paid', remarks: 'All clear. Site handed over to contractor.' },
      { id: 'comp_2', woreda: 'Girja Woreda', affectedPaps: 85, compensationRequired: 12.80, compensationPaid: 9.20, unpaidBalance: 3.60, status: 'Partially Paid', remarks: '3.6M Birr pending final validation of property deeds.' },
      { id: 'comp_3', woreda: 'Melka Desta', affectedPaps: 64, compensationRequired: 8.50, compensationPaid: 0.00, unpaidBalance: 8.50, status: 'Unpaid', remarks: 'Dispute over land ownership boundaries; under mediation.' },
      { id: 'comp_4', woreda: 'Meleya-Mejo', affectedPaps: 110, compensationRequired: 18.20, compensationPaid: 18.20, unpaidBalance: 0.00, status: 'Fully Paid', remarks: 'Compensation completed.' }
    ],
    utilityCompensation: [
      { id: 'util_1', utilityType: 'Electric Power Lines', ownerAgency: 'Ethiopian Electric Utility (EEU)', quantity: '142 Poles', compensationRequired: 4.50, compensationPaid: 3.00, unpaidBalance: 1.50, status: 'Partially Paid', remarks: 'Poles relocation in progress. Partial payment made.' },
      { id: 'util_2', utilityType: 'Telecom Copper & Fiber Cables', ownerAgency: 'Ethio Telecom', quantity: '3.8 Km Line', compensationRequired: 2.10, compensationPaid: 2.10, unpaidBalance: 0.00, status: 'Fully Paid', remarks: 'Relocation fully completed and verified.' },
      { id: 'util_3', utilityType: 'Water Supply Pipelines', ownerAgency: 'Woreda Water Bureau', quantity: '2.5 Km Pipe', compensationRequired: 3.80, compensationPaid: 0.00, unpaidBalance: 3.80, status: 'Unpaid', remarks: 'Survey and cost estimation finalized; awaiting funding release.' }
    ],
    rowStatus: [
      { id: 'row_status_1', from: 'Km 0+000', to: 'Km 01+000', length: '1.00 Km', contractorRequestDate: '2026-06-15', handedOverDate: '2026-09-20', status: 'Fully Handover', remark: 'Ready for excavation' },
      { id: 'row_status_2', from: 'Km 01+000', to: 'Km 05+000', length: '4.00 Km', contractorRequestDate: '2026-09-05', status: 'Partially Handover', remark: 'Electric pole removal pending' },
      { id: 'row_status_3', from: 'Km 05+000', to: 'Km 12+000', length: '7.00 Km', contractorRequestDate: '2026-07-10', status: 'Not Handover', remark: 'Disputed PAP claims under review' }
    ],
    monthly: getDefaultMonthly(),
    series: defaultDBBSeries(),
    quantities: [
      { name: 'Site Clearing (Ha)', design: 2222, plan: 333244, exec: 345353 },
      { name: 'Common Excavation (M3)', design: 2321847, plan: 2608000, exec: 2493000 },
      { name: 'Embankment/Fill (M3)', design: 1237439.05, plan: 625972.06, exec: 425972.06 },
      { name: 'Rock Excavation (M3)', design: 1237439.05, plan: 625972.06, exec: 425972.06 },
      { name: 'Capping (M3)', design: 237295, plan: 84437, exec: 73847 },
      { name: 'Sub Base (Km)', design: 65, plan: 38.57, exec: 33.48 },
      { name: 'Base Course (Km)', design: 65, plan: 38.57, exec: 21.75 },
      { name: 'Prime Coating (Km)', design: 65, plan: 38.57, exec: 21.75 },
      { name: 'Asphalt Concrete (Km)', design: 65, plan: 34.14, exec: 20.75 },
      { name: 'Total Pipe Culvert (No.)', design: 115, plan: 105, exec: 73 },
      { name: 'Slab Culvert (No.)', design: 25, plan: 25, exec: 18 },
      { name: 'Box Culvert (No.)', design: 5, plan: 5, exec: 0 },
      { name: 'Retaining Wall (Km)', design: 12, plan: 8, exec: 4.55 },
      { name: 'Bridge (No)', design: 2, plan: 2, exec: 0 }
    ],
    progressPlan: { 
      contractor: { month: 2.75, quarter: 5.12, efy: 7.35, todate: 65.00 }, 
      era: { month: 1.50, quarter: 3.00, efy: 4.00, todate: 34.50 }, 
      actual: { month: 2.28, quarter: 3.73, efy: 4.80, todate: 27.29 } 
    },
    progressPlanHistory: [],
    payment: [
      { item: 'Advance Repayment', amount: 142813055.14, percent: 11.80 },
      { item: 'Advance Payment', amount: 242100998.82, percent: 20.00 },
      { item: 'Total Todate Bill Summary', amount: 352765709.63, percent: 28.67 },
      { item: 'Remaining', amount: 1275106058.55, percent: 78.33 },
      { item: 'Price Adjustment', amount: 409350736.29, percent: 25.15 },
      { item: 'Total Todate Certified IPC', amount: 762116445.92, percent: 46.82 }
    ],
    annual: [
      { year: 2020, amount: 0, km: 0, percent: 0 },
      { year: 2021, amount: 4.04, km: 4.04, percent: 6.21 },
      { year: 2022, amount: 6.64, km: 6.64, percent: 10.21 },
      { year: 2023, amount: 9.24, km: 9.24, percent: 14.21 },
      { year: 2024, amount: 11.84, km: 11.84, percent: 18.21 }
    ],
    linear: generateLinearData(),
    linearSpur: generateSpurLinearData(),
    linearPlan: generateLinearPlanData(),
    linearPlanSpur: generateSpurLinearPlanData(),
    kpiAllocated: generateKpiAllocated('DBB'),
    kpiGroupTargets: { G1: 100, G2: 100, G3: 100, G4: 100, G5: 100 },
    history: [],
    workProgram: defaultWorkProgram(),
    bonds: [
      { sno: 1, type: 'Performance Guarantee', bank: 'Commercial Bank of Ethiopia', amount: 155570816.79, amountUsd: 1350000, issueDate: '2020-05-15', expireDate: '2027-12-31', status: 'Valid' },
      { sno: 2, type: 'Advance Payment Guarantee', bank: 'Awash Bank', amount: 242100998.82, amountUsd: 2100000, issueDate: '2020-06-01', expireDate: '2024-06-01', status: 'Recovered' },
      { sno: 3, type: 'Retention Money Guarantee', bank: 'Nib International Bank', amount: 50000000, amountUsd: 435000, issueDate: '2021-01-15', expireDate: '2027-01-15', status: 'Valid' }
    ],
    resourceMobilization: [
      { id: 'res_1', desc: 'Asphalt Paver (No.)', category: 'equipment', originalPlan: 3, revisedPlan: 3, available: 2, deficiency: 1, breakdown: '1 in good condition, 1 undergoing minor repair' },
      { id: 'res_2', desc: 'Motor Grader (No.)', category: 'equipment', originalPlan: 8, revisedPlan: 10, available: 9, deficiency: 1, breakdown: '9 active on sub-grade and base construction' },
      { id: 'res_3', desc: 'Excavator (No.)', category: 'equipment', originalPlan: 6, revisedPlan: 7, available: 7, deficiency: 0, breakdown: '7 active on rock cutting sections' },
      { id: 'res_4', desc: 'Dump Trucks (No.)', category: 'equipment', originalPlan: 45, revisedPlan: 50, available: 42, deficiency: 8, breakdown: '42 active, 8 pending arrival' },
      { id: 'res_5', desc: 'Aggregate Crusher (Set)', category: 'equipment', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: '2 fully operational at quarry sites' },
      { id: 'res_6', desc: 'Vibratory Soil Compactors (No.)', category: 'equipment', originalPlan: 6, revisedPlan: 6, available: 6, deficiency: 0, breakdown: 'All 6 active on embankment layers' },
      { id: 'res_7', desc: 'Heavy Bulldozer (CAT D8) (No.)', category: 'equipment', originalPlan: 4, revisedPlan: 4, available: 4, deficiency: 0, breakdown: 'Working at rock borrowing pit' },
      { id: 'res_p1', desc: 'Project Manager (Key Staff)', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Full-time resident site representation' },
      { id: 'res_p2', desc: 'Senior Highway Engineer (Key Staff)', category: 'personnel', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: 'Stationed at section Km 15+000 - 45+000' },
      { id: 'res_p3', desc: 'Chief Materials Engineer (Key Staff)', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Supervising central laboratory & plant QA' },
      { id: 'res_p4', desc: 'Chief Surveyor & Geodetic Specialist', category: 'personnel', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: 'Active on centerline re-establishment' },
      { id: 'res_p5', desc: 'Environmental & Social Specialist', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Monitoring borrow pit rehabilitation' }
    ],
    materialProduction: [
      { id: 'mat_1', desc: 'Sub-base material production', category: 'Production', scope: '250,000 M3', monthlyTarget: 14000, previousMonthTotal: 172500, thisMonth: 12500, totalToDate: 185000, used: 120000, availableStock: 15400, remainingBalance: 65000 },
      { id: 'mat_2', desc: 'Aggregate Base Course (0-40mm)', category: 'Production', scope: '160,000 M3', monthlyTarget: 8500, previousMonthTotal: 86800, thisMonth: 8200, totalToDate: 95000, used: 30000, availableStock: 12000, remainingBalance: 65000 },
      { id: 'mat_3', desc: 'Asphalt Concrete (AC) production', category: 'Production', scope: '90,000 Ton', monthlyTarget: 4500, previousMonthTotal: 43500, thisMonth: 4500, totalToDate: 48000, used: 6000, availableStock: 1500, remainingBalance: 42000 },
      { id: 'mat_4', desc: 'Structural concrete batching', category: 'Production', scope: '35,000 M3', monthlyTarget: 1200, previousMonthTotal: 21900, thisMonth: 1100, totalToDate: 23000, used: 11000, availableStock: 2500, remainingBalance: 12000 },
      { id: 'sup_1', desc: 'Reinforcement Steel Bars (Grade 60)', category: 'Steel & Reinforcement', scope: '6,500 Ton', monthlyTarget: 450, previousMonthTotal: 3790, thisMonth: 410, totalToDate: 4200, used: 3550, availableStock: 650, remainingBalance: 2300 },
      { id: 'sup_2', desc: 'Portland Pozzolana Cement (PPC 42.5N)', category: 'Cement & Binders', scope: '120,000 Bags', monthlyTarget: 8500, previousMonthTotal: 73800, thisMonth: 8200, totalToDate: 82000, used: 74600, availableStock: 7400, remainingBalance: 38000 },
      { id: 'sup_3', desc: 'Bitumen 60/70 Penetration Grade', category: 'Bitumen & Asphalt Logistics', scope: '4,200 Ton', monthlyTarget: 350, previousMonthTotal: 2485, thisMonth: 365, totalToDate: 2850, used: 2430, availableStock: 420, remainingBalance: 1350 },
      { id: 'sup_4', desc: 'Diesel Fuel for Heavy Fleet & Plant', category: 'Fuel & Energy Logistics', scope: '2,500,000 Liters', monthlyTarget: 180000, previousMonthTotal: 1452000, thisMonth: 168000, totalToDate: 1620000, used: 1575000, availableStock: 45000, remainingBalance: 880000 },
      { id: 'sup_5', desc: 'Corrugated Metal Pipes (CMP) & Culverts', category: 'Pipes & Drainage Structures', scope: '8,500 Meters', monthlyTarget: 600, previousMonthTotal: 5520, thisMonth: 580, totalToDate: 6100, used: 5350, availableStock: 750, remainingBalance: 2400 },
      { id: 'sup_6', desc: 'Geotextile & Sub-surface Filter Fabric', category: 'Geosynthetics & Filters', scope: '150,000 M2', monthlyTarget: 12000, previousMonthTotal: 96800, thisMonth: 13200, totalToDate: 110000, used: 96000, availableStock: 14000, remainingBalance: 40000 }
    ],
    monthlyResourceRecords: [
      {
        id: 'mrec_2026_09',
        month: '2026-09',
        monthName: 'September 2026',
        recordedDate: '2026-09-12',
        recordedBy: 'ErsidoAbayneh@gmail.com',
        status: 'Approved',
        notes: 'Dry weather facilitated steady quarry operations and bitumen supply dispatch to site.',
        resourceMobilization: [
          { id: 'res_1', desc: 'Asphalt Paver (No.)', category: 'equipment', originalPlan: 3, revisedPlan: 3, available: 2, deficiency: 1, breakdown: '1 in good condition, 1 undergoing minor repair' },
          { id: 'res_2', desc: 'Motor Grader (No.)', category: 'equipment', originalPlan: 8, revisedPlan: 10, available: 9, deficiency: 1, breakdown: '9 active on sub-grade and base construction' },
          { id: 'res_3', desc: 'Excavator (No.)', category: 'equipment', originalPlan: 6, revisedPlan: 7, available: 7, deficiency: 0, breakdown: '7 active on rock cutting sections' },
          { id: 'res_4', desc: 'Dump Trucks (No.)', category: 'equipment', originalPlan: 45, revisedPlan: 50, available: 42, deficiency: 8, breakdown: '42 active, 8 pending arrival' },
          { id: 'res_5', desc: 'Aggregate Crusher (Set)', category: 'equipment', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: '2 fully operational at quarry sites' },
          { id: 'res_6', desc: 'Vibratory Soil Compactors (No.)', category: 'equipment', originalPlan: 6, revisedPlan: 6, available: 6, deficiency: 0, breakdown: 'All 6 active on embankment layers' },
          { id: 'res_7', desc: 'Heavy Bulldozer (CAT D8) (No.)', category: 'equipment', originalPlan: 4, revisedPlan: 4, available: 4, deficiency: 0, breakdown: 'Working at rock borrowing pit' },
          { id: 'res_p1', desc: 'Project Manager (Key Staff)', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Full-time resident site representation' },
          { id: 'res_p2', desc: 'Senior Highway Engineer (Key Staff)', category: 'personnel', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: 'Stationed at section Km 15+000 - 45+000' },
          { id: 'res_p3', desc: 'Chief Materials Engineer (Key Staff)', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Supervising central laboratory & plant QA' },
          { id: 'res_p4', desc: 'Chief Surveyor & Geodetic Specialist', category: 'personnel', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: 'Active on centerline re-establishment' },
          { id: 'res_p5', desc: 'Environmental & Social Specialist', category: 'personnel', originalPlan: 1, revisedPlan: 1, available: 1, deficiency: 0, breakdown: 'Monitoring borrow pit rehabilitation' }
        ],
        materialProduction: [
          { id: 'mat_1', desc: 'Sub-base material production', category: 'Production', scope: '250,000 M3', monthlyTarget: 14000, previousMonthTotal: 172500, thisMonth: 12500, totalToDate: 185000, used: 120000, availableStock: 15400, remainingBalance: 65000 },
          { id: 'mat_2', desc: 'Aggregate Base Course (0-40mm)', category: 'Production', scope: '160,000 M3', monthlyTarget: 8500, previousMonthTotal: 86800, thisMonth: 8200, totalToDate: 95000, used: 30000, availableStock: 12000, remainingBalance: 65000 },
          { id: 'mat_3', desc: 'Asphalt Concrete (AC) production', category: 'Production', scope: '90,000 Ton', monthlyTarget: 4500, previousMonthTotal: 43500, thisMonth: 4500, totalToDate: 48000, used: 6000, availableStock: 1500, remainingBalance: 42000 },
          { id: 'mat_4', desc: 'Structural concrete batching', category: 'Production', scope: '35,000 M3', monthlyTarget: 1200, previousMonthTotal: 21900, thisMonth: 1100, totalToDate: 23000, used: 11000, availableStock: 2500, remainingBalance: 12000 },
          { id: 'sup_1', desc: 'Reinforcement Steel Bars (Grade 60)', category: 'Steel & Reinforcement', scope: '6,500 Ton', monthlyTarget: 450, previousMonthTotal: 3790, thisMonth: 410, totalToDate: 4200, used: 3550, availableStock: 650, remainingBalance: 2300 },
          { id: 'sup_2', desc: 'Portland Pozzolana Cement (PPC 42.5N)', category: 'Cement & Binders', scope: '120,000 Bags', monthlyTarget: 8500, previousMonthTotal: 73800, thisMonth: 8200, totalToDate: 82000, used: 74600, availableStock: 7400, remainingBalance: 38000 },
          { id: 'sup_3', desc: 'Bitumen 60/70 Penetration Grade', category: 'Bitumen & Asphalt Logistics', scope: '4,200 Ton', monthlyTarget: 350, previousMonthTotal: 2485, thisMonth: 365, totalToDate: 2850, used: 2430, availableStock: 420, remainingBalance: 1350 },
          { id: 'sup_4', desc: 'Diesel Fuel for Heavy Fleet & Plant', category: 'Fuel & Energy Logistics', scope: '2,500,000 Liters', monthlyTarget: 180000, previousMonthTotal: 1452000, thisMonth: 168000, totalToDate: 1620000, used: 1575000, availableStock: 45000, remainingBalance: 880000 },
          { id: 'sup_5', desc: 'Corrugated Metal Pipes (CMP) & Culverts', category: 'Pipes & Drainage Structures', scope: '8,500 Meters', monthlyTarget: 600, previousMonthTotal: 5520, thisMonth: 580, totalToDate: 6100, used: 5350, availableStock: 750, remainingBalance: 2400 },
          { id: 'sup_6', desc: 'Geotextile & Sub-surface Filter Fabric', category: 'Geosynthetics & Filters', scope: '150,000 M2', monthlyTarget: 12000, previousMonthTotal: 96800, thisMonth: 13200, totalToDate: 110000, used: 96000, availableStock: 14000, remainingBalance: 40000 }
        ]
      },
      {
        id: 'mrec_2026_08',
        month: '2026-08',
        monthName: 'August 2026',
        recordedDate: '2026-08-31',
        recordedBy: 'ErsidoAbayneh@gmail.com',
        status: 'Finalized',
        notes: 'Intermittent rainfall caused minor disruption in quarry hauling; fuel reserves maintained above safety threshold.',
        resourceMobilization: [
          { id: 'res_1', desc: 'Asphalt Paver (No.)', category: 'equipment', originalPlan: 3, revisedPlan: 3, available: 2, deficiency: 1, breakdown: '1 in good condition, 1 undergoing minor repair' },
          { id: 'res_2', desc: 'Motor Grader (No.)', category: 'equipment', originalPlan: 8, revisedPlan: 10, available: 8, deficiency: 2, breakdown: '8 active on sub-grade construction' },
          { id: 'res_3', desc: 'Excavator (No.)', category: 'equipment', originalPlan: 6, revisedPlan: 7, available: 7, deficiency: 0, breakdown: '7 active on rock cutting sections' },
          { id: 'res_4', desc: 'Dump Trucks (No.)', category: 'equipment', originalPlan: 45, revisedPlan: 50, available: 40, deficiency: 10, breakdown: '40 active trucks on aggregate haulage' },
          { id: 'res_5', desc: 'Aggregate Crusher (Set)', category: 'equipment', originalPlan: 2, revisedPlan: 2, available: 2, deficiency: 0, breakdown: '2 fully operational at quarry sites' }
        ],
        materialProduction: [
          { id: 'mat_1', desc: 'Sub-base material production', category: 'Production', scope: '250,000 M3', monthlyTarget: 14000, previousMonthTotal: 160700, thisMonth: 11800, totalToDate: 172500, used: 110000, availableStock: 14000, remainingBalance: 77500 },
          { id: 'mat_2', desc: 'Aggregate Base Course (0-40mm)', category: 'Production', scope: '160,000 M3', monthlyTarget: 8500, previousMonthTotal: 79000, thisMonth: 7800, totalToDate: 86800, used: 26000, availableStock: 10500, remainingBalance: 73200 },
          { id: 'mat_3', desc: 'Asphalt Concrete (AC) production', category: 'Production', scope: '90,000 Ton', monthlyTarget: 4500, previousMonthTotal: 39400, thisMonth: 4100, totalToDate: 43500, used: 5200, availableStock: 1200, remainingBalance: 46500 },
          { id: 'mat_4', desc: 'Structural concrete batching', category: 'Production', scope: '35,000 M3', monthlyTarget: 1200, previousMonthTotal: 20950, thisMonth: 950, totalToDate: 21900, used: 10200, availableStock: 2100, remainingBalance: 13100 },
          { id: 'sup_1', desc: 'Reinforcement Steel Bars (Grade 60)', category: 'Steel & Reinforcement', scope: '6,500 Ton', monthlyTarget: 450, previousMonthTotal: 3400, thisMonth: 390, totalToDate: 3790, used: 3100, availableStock: 690, remainingBalance: 2710 },
          { id: 'sup_2', desc: 'Portland Pozzolana Cement (PPC 42.5N)', category: 'Cement & Binders', scope: '120,000 Bags', monthlyTarget: 8500, previousMonthTotal: 65900, thisMonth: 7900, totalToDate: 73800, used: 67200, availableStock: 6600, remainingBalance: 46200 },
          { id: 'sup_3', desc: 'Bitumen 60/70 Penetration Grade', category: 'Bitumen & Asphalt Logistics', scope: '4,200 Ton', monthlyTarget: 350, previousMonthTotal: 2165, thisMonth: 320, totalToDate: 2485, used: 2150, availableStock: 335, remainingBalance: 1715 },
          { id: 'sup_4', desc: 'Diesel Fuel for Heavy Fleet & Plant', category: 'Fuel & Energy Logistics', scope: '2,500,000 Liters', monthlyTarget: 180000, previousMonthTotal: 1297000, thisMonth: 155000, totalToDate: 1452000, used: 1410000, availableStock: 42000, remainingBalance: 1048000 },
          { id: 'sup_5', desc: 'Corrugated Metal Pipes (CMP) & Culverts', category: 'Pipes & Drainage Structures', scope: '8,500 Meters', monthlyTarget: 600, previousMonthTotal: 4980, thisMonth: 540, totalToDate: 5520, used: 4800, availableStock: 720, remainingBalance: 2980 },
          { id: 'sup_6', desc: 'Geotextile & Sub-surface Filter Fabric', category: 'Geosynthetics & Filters', scope: '150,000 M2', monthlyTarget: 12000, previousMonthTotal: 84500, thisMonth: 12300, totalToDate: 96800, used: 84000, availableStock: 12800, remainingBalance: 53200 }
        ]
      }
    ],
    monthlyGradingRecords: getDefaultMonthlyGradingRecords(),
    ipcTracker: [
      {
        id: 'ipc_1',
        paymentNo: 'IPC No. 1',
        period: 'Nov 2025',
        grossBillEtb: 265000000.00,
        grossBillUsd: 2200000.00,
        priceAdjustmentEtb: 14250000.00,
        advanceRepaymentEtb: 24500000.00,
        retentionEtb: 12649001.18,
        certifiedEtb: 242100998.82,
        certifiedUsd: 2100000,
        status: 'Paid',
        statusEtb: 'Paid',
        statusUsd: 'Paid',
        submissionDate: '2025-11-15',
        certificationDate: '2025-11-30',
        remarks: 'Initial interim payment certificate including earthwork & drainage works.'
      },
      {
        id: 'ipc_2',
        paymentNo: 'IPC No. 2',
        period: 'Jan 2026',
        grossBillEtb: 128400000.00,
        grossBillUsd: 1050000.00,
        priceAdjustmentEtb: 8650000.00,
        advanceRepaymentEtb: 21000000.00,
        retentionEtb: 5549400.00,
        certifiedEtb: 110500600.00,
        certifiedUsd: 950000,
        status: 'Paid',
        statusEtb: 'Paid',
        statusUsd: 'Paid',
        submissionDate: '2026-02-20',
        certificationDate: '2026-03-01',
        remarks: 'Subbase and crushed aggregate base course works with price escalation.'
      },
      {
        id: 'ipc_3',
        paymentNo: 'IPC No. 3 (Interim Claim)',
        period: 'Feb 2026',
        grossBillEtb: 142000000.00,
        grossBillUsd: 720000.00,
        priceAdjustmentEtb: 11200000.00,
        advanceRepaymentEtb: 21000000.00,
        retentionEtb: 6750000.00,
        certifiedEtb: 125450000.00,
        certifiedUsd: 650000,
        status: 'Unpaid',
        statusEtb: 'Unpaid',
        statusUsd: 'Unpaid',
        submissionDate: '2026-03-10',
        certificationDate: '2026-03-25',
        remarks: 'Asphalt concrete wearing course & major bridge structures under review.'
      },
      {
        id: 'ipc_4',
        paymentNo: 'IPC No. 4 (Draft)',
        period: 'May 2026',
        grossBillEtb: 98000000.00,
        grossBillUsd: 800000.00,
        priceAdjustmentEtb: 7400000.00,
        advanceRepaymentEtb: 15500000.00,
        retentionEtb: 4450000.00,
        certifiedEtb: 85450000.00,
        certifiedUsd: 720000,
        status: 'Unpaid',
        statusEtb: 'Unpaid',
        statusUsd: 'Unpaid',
        submissionDate: '2026-05-25',
        remarks: 'Draft monthly payment certificate under consultant verification.'
      }
    ],
    usdExchangeRate: 57.50,
    risks: defaultRoadRisks(),
    dailyActivities: defaultDailyActivities(),
    supervisionConsultant: defaultSupervisionConsultant()
  };
}

export function blankProjectTemplate(): Project {
  const d = defaultProjectTemplate();
  d.id = 'proj_' + Date.now();
  d.name = 'New Project';
  d.physicalProgress = 0;
  d.origAmount = 0;
  d.variation = 0;
  d.lengthKm = 0;
  d.provisionalSum = 0;
  d.client = 'Ethiopian Roads Administration';
  d.consultant = '';
  d.contractor = '';
  d.signDate = new Date().toISOString().split('T')[0];
  d.startDate = new Date().toISOString().split('T')[0];
  d.origDays = 0;
  d.eotDays = 0;
  d.classification = 'DS-4';
  d.programDirectorate = 'Southern';
  d.pmo = 'PMO 1';
  d.regionalState = 'Oromia';
  d.progressPlanLabels = { monthLabel: 'Aug 2026', quarterLabel: 'Q1 (Jul-Sep 2026)', efyLabel: '2019' };
  d.progressPlanHistory = [];
  d.series.forEach(s => {
    s.contractAmt = 0;
    s.execAmt = 0;
    s.progress = 0;
    if (s.contractPct !== undefined) s.contractPct = 0;
  });
  d.quantities.forEach(q => {
    q.design = 0;
    q.plan = 0;
    q.exec = 0;
  });
  d.monthly.forEach(m => {
    m.originalPlan = 0;
    m.revisedPlan = 0;
    m.actual = 0;
  });
  d.payment.forEach(p => {
    p.amount = 0;
    p.percent = 0;
  });
  d.annual.forEach(a => {
    a.amount = 0;
    a.percent = 0;
  });
  d.progressPlan.contractor = { month: 0, quarter: 0, efy: 0, todate: 0 };
  d.progressPlan.era = { month: 0, quarter: 0, efy: 0, todate: 0 };
  d.progressPlan.actual = { month: 0, quarter: 0, efy: 0, todate: 0 };
  d.contractAmountEtb = 0;
  d.revisedContractAmountEtb = 0;
  d.bonds = [];
  d.issues = [];
  d.dailyActivities = [];
  d.lengthKm = 0;
  d.spurRoadLengthKm = 0;
  d.linear = generateEmptyLinearData();
  d.linearSpur = generateEmptyLinearData();
  d.rowMetrics = defaultZeroRowMetrics();
  d.rowCompensation = [];
  d.utilityCompensation = [];
  d.rowStatus = [];
  d.workProgram = [];
  d.resourceMobilization = [];
  d.materialProduction = [];
  d.monthlyResourceRecords = [];
  d.monthlyGradingRecords = [];
  d.ipcTracker = [];
  d.images = [];
  d.history = [];
  d.risks = [];
  d.supervisionConsultant = {
    firmName: '',
    associationType: 'Sole Consultant',
    jvPartners: '',
    contractRefNo: '',
    contractSignDate: '',
    commencementDate: '',
    originalCompletionDate: '',
    revisedCompletionDate: '',
    originalFeeEtb: 0,
    revisedFeeEtb: 0,
    originalFeeUsd: 0,
    revisedFeeUsd: 0,
    contractType: 'Time-Based',
    residentEngineerName: '',
    residentEngineerPhone: '',
    residentEngineerEmail: '',
    headOfficeAddress: '',
    siteOfficeLocation: '',
    scopeOfServices: '',
    performanceRating: 'Satisfactory',
    personnel: [],
    invoices: [],
    submittalKpis: [],
    previousConsultants: [],
    targetOverrides: {}
  };
  d.lastModifiedBy = null;
  d.lastModifiedAt = null;
  d.lastModifiedSection = null;
  d.approvedBy = null;
  d.approvedAt = null;
  d.approverRole = null;
  
  // Initialize all KPI indicators with zero default, keeping only Risk Management (G8)
  const dbbZero = generateKpiAllocated('DBB', true);
  const dbZero = generateKpiAllocated('DB', true);
  const combinedMap = new Map<string, KpiAllocatedItem>();
  dbbZero.forEach(item => combinedMap.set(item.itemId, item));
  dbZero.forEach(item => combinedMap.set(item.itemId, item));
  d.kpiAllocated = Array.from(combinedMap.values());
  return d;
}

export interface SixMonthSemesterGrading {
  semesterKey: string;
  fiscalYearLabel: string;
  semesterLabel: string;
  semesterType: 'H1' | 'H2';
  fyStartYear: number;
  fyEndYear: number;
  monthsCount: number;
  monthsList: string[];
  records: MonthlyGradingRecord[];

  contractorAvgScore: number;
  contractorGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  contractorStanding: string;
  contractorTotalPlanMonthly: number;
  contractorTotalActualMonthly: number;
  contractorAvgSpi: number;

  consultantAvgSlaScore: number;
  consultantAvgFiveDimScore: number;
  consultantAvgCombinedScore: number;
  consultantGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  consultantStanding: string;
}

export function getSixMonthCumulativeGrading(records: MonthlyGradingRecord[]): SixMonthSemesterGrading[] {
  if (!records || records.length === 0) return [];

  const semesterMap = new Map<string, {
    semesterKey: string;
    fiscalYearLabel: string;
    semesterLabel: string;
    semesterType: 'H1' | 'H2';
    fyStartYear: number;
    fyEndYear: number;
    records: MonthlyGradingRecord[];
  }>();

  records.forEach(r => {
    const ym = parseMonthToYyyyMm(r.month || r.recordedDate);
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return;

    const yyyy = parseInt(ym.substring(0, 4), 10);
    const mm = parseInt(ym.substring(5, 7), 10);

    let fyStartYear: number;
    let fyEndYear: number;
    let semesterType: 'H1' | 'H2';
    let semesterLabel: string;

    if (mm >= 7) {
      fyStartYear = yyyy;
      fyEndYear = yyyy + 1;
      semesterType = 'H1';
      semesterLabel = 'Semester 1 (Jul - Dec)';
    } else {
      fyStartYear = yyyy - 1;
      fyEndYear = yyyy;
      semesterType = 'H2';
      semesterLabel = 'Semester 2 (Jan - Jun)';
    }

    const fyShort = `${fyStartYear}/${String(fyEndYear).slice(-2)}`;
    const semesterKey = `${fyShort}-${semesterType}`;
    const fiscalYearLabel = `FY ${fyShort}`;

    if (!semesterMap.has(semesterKey)) {
      semesterMap.set(semesterKey, {
        semesterKey,
        fiscalYearLabel,
        semesterLabel,
        semesterType,
        fyStartYear,
        fyEndYear,
        records: []
      });
    }

    semesterMap.get(semesterKey)!.records.push(r);
  });

  const results: SixMonthSemesterGrading[] = [];

  semesterMap.forEach((group) => {
    const sortedRecs = [...group.records].sort((a, b) => compareMonthsDesc(b.month, a.month, b.recordedDate, a.recordedDate));
    const count = sortedRecs.length;
    if (count === 0) return;

    const monthsList = sortedRecs.map(r => r.monthName || r.month);

    const sumContractorScore = sortedRecs.reduce((acc, r) => acc + (typeof r.contractorScore === 'number' ? r.contractorScore : 80), 0);
    const contractorAvgScore = Number((sumContractorScore / count).toFixed(1));
    const contractorGrade: 'A' | 'B' | 'C' | 'D' | 'F' = getContractorEvalGradeFromScore(contractorAvgScore);
    const contractorStanding = getContractorEvalStandingFromScore(contractorAvgScore);

    const contractorTotalPlanMonthly = Number(sortedRecs.reduce((acc, r) => acc + (r.contractorPlanMonthly ?? 0), 0).toFixed(2));
    const contractorTotalActualMonthly = Number(sortedRecs.reduce((acc, r) => acc + (r.contractorActualMonthly ?? 0), 0).toFixed(2));
    const contractorAvgSpi = contractorTotalPlanMonthly > 0 ? Number((contractorTotalActualMonthly / contractorTotalPlanMonthly).toFixed(2)) : 1.0;

    const sumSlaScore = sortedRecs.reduce((acc, r) => acc + (typeof r.consultantSlaTurnaroundScore === 'number' ? r.consultantSlaTurnaroundScore : 85), 0);
    const consultantAvgSlaScore = Number((sumSlaScore / count).toFixed(1));

    const sumFiveDimScore = sortedRecs.reduce((acc, r) => acc + (typeof r.consultantFiveDimScore === 'number' ? r.consultantFiveDimScore : 80), 0);
    const consultantAvgFiveDimScore = Number((sumFiveDimScore / count).toFixed(1));

    const sumCombinedScore = sortedRecs.reduce((acc, r) => acc + (typeof r.consultantOverallScore === 'number' ? r.consultantOverallScore : 82.5), 0);
    const consultantAvgCombinedScore = Number((sumCombinedScore / count).toFixed(1));

    const consGradeMeta = getConsultantEvalGradeFromScore(consultantAvgCombinedScore);
    const consultantGrade = consGradeMeta.grade as 'A' | 'B' | 'C' | 'D' | 'F';
    const consultantStanding = consGradeMeta.standing;

    results.push({
      semesterKey: group.semesterKey,
      fiscalYearLabel: group.fiscalYearLabel,
      semesterLabel: group.semesterLabel,
      semesterType: group.semesterType,
      fyStartYear: group.fyStartYear,
      fyEndYear: group.fyEndYear,
      monthsCount: count,
      monthsList,
      records: sortedRecs,

      contractorAvgScore,
      contractorGrade,
      contractorStanding,
      contractorTotalPlanMonthly,
      contractorTotalActualMonthly,
      contractorAvgSpi,

      consultantAvgSlaScore,
      consultantAvgFiveDimScore,
      consultantAvgCombinedScore,
      consultantGrade,
      consultantStanding
    });
  });

  return results.sort((a, b) => {
    if (a.fyStartYear !== b.fyStartYear) return b.fyStartYear - a.fyStartYear;
    return a.semesterType === 'H2' ? -1 : 1;
  });
}

export interface QuarterlyCumulativeGrading {
  quarterKey: string;
  fiscalYearLabel: string;
  quarterLabel: string;
  quarterType: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  quarterNum: 1 | 2 | 3 | 4;
  fyStartYear: number;
  fyEndYear: number;
  monthsCount: number;
  monthsList: string[];
  records: MonthlyGradingRecord[];

  contractorAvgScore: number;
  contractorGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  contractorStanding: string;

  consultantAvgCombinedScore: number;
  consultantGrade: string;
  consultantStanding: string;
}

export function getQuarterlyCumulativeGrading(
  records: MonthlyGradingRecord[],
  consultantThresholds = DEFAULT_GRADE_THRESHOLDS
): QuarterlyCumulativeGrading[] {
  if (!records || records.length === 0) return [];

  const quarterMap = new Map<string, {
    quarterKey: string;
    fiscalYearLabel: string;
    quarterLabel: string;
    quarterType: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    quarterNum: 1 | 2 | 3 | 4;
    fyStartYear: number;
    fyEndYear: number;
    records: MonthlyGradingRecord[];
  }>();

  records.forEach(r => {
    const ym = parseMonthToYyyyMm(r.month || r.recordedDate);
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return;

    const yyyy = parseInt(ym.substring(0, 4), 10);
    const mm = parseInt(ym.substring(5, 7), 10);

    let fyStartYear: number;
    let fyEndYear: number;
    let quarterType: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    let quarterNum: 1 | 2 | 3 | 4;
    let quarterLabel: string;

    if (mm >= 7 && mm <= 9) {
      fyStartYear = yyyy;
      fyEndYear = yyyy + 1;
      quarterType = 'Q1';
      quarterNum = 1;
      quarterLabel = 'Quarter 1 (Jul - Sep)';
    } else if (mm >= 10 && mm <= 12) {
      fyStartYear = yyyy;
      fyEndYear = yyyy + 1;
      quarterType = 'Q2';
      quarterNum = 2;
      quarterLabel = 'Quarter 2 (Oct - Dec)';
    } else if (mm >= 1 && mm <= 3) {
      fyStartYear = yyyy - 1;
      fyEndYear = yyyy;
      quarterType = 'Q3';
      quarterNum = 3;
      quarterLabel = 'Quarter 3 (Jan - Mar)';
    } else {
      fyStartYear = yyyy - 1;
      fyEndYear = yyyy;
      quarterType = 'Q4';
      quarterNum = 4;
      quarterLabel = 'Quarter 4 (Apr - Jun)';
    }

    const fyShort = `${fyStartYear}/${String(fyEndYear).slice(-2)}`;
    const quarterKey = `${fyShort}-${quarterType}`;
    const fiscalYearLabel = `FY ${fyShort}`;

    if (!quarterMap.has(quarterKey)) {
      quarterMap.set(quarterKey, {
        quarterKey,
        fiscalYearLabel,
        quarterLabel,
        quarterType,
        quarterNum,
        fyStartYear,
        fyEndYear,
        records: []
      });
    }

    quarterMap.get(quarterKey)!.records.push(r);
  });

  const results: QuarterlyCumulativeGrading[] = [];

  quarterMap.forEach((group) => {
    const sortedRecs = [...group.records].sort((a, b) => compareMonthsDesc(b.month, a.month, b.recordedDate, a.recordedDate));
    const count = sortedRecs.length;
    if (count === 0) return;

    const monthsList = sortedRecs.map(r => r.monthName || r.month);

    const sumContractorScore = sortedRecs.reduce((acc, r) => acc + (typeof r.contractorScore === 'number' ? r.contractorScore : 80), 0);
    const contractorAvgScore = Number((sumContractorScore / count).toFixed(1));
    const contractorGrade = getContractorEvalGradeFromScore(contractorAvgScore);
    const contractorStanding = getContractorEvalStandingFromScore(contractorAvgScore);

    const sumCombinedScore = sortedRecs.reduce((acc, r) => acc + (typeof r.consultantOverallScore === 'number' ? r.consultantOverallScore : 82.5), 0);
    const consultantAvgCombinedScore = Number((sumCombinedScore / count).toFixed(1));
    const consGradeMeta = getConsultantEvalGradeFromScore(consultantAvgCombinedScore, consultantThresholds);

    results.push({
      quarterKey: group.quarterKey,
      fiscalYearLabel: group.fiscalYearLabel,
      quarterLabel: group.quarterLabel,
      quarterType: group.quarterType,
      quarterNum: group.quarterNum,
      fyStartYear: group.fyStartYear,
      fyEndYear: group.fyEndYear,
      monthsCount: count,
      monthsList,
      records: sortedRecs,

      contractorAvgScore,
      contractorGrade,
      contractorStanding,

      consultantAvgCombinedScore,
      consultantGrade: consGradeMeta.grade,
      consultantStanding: consGradeMeta.standing
    });
  });

  return results.sort((a, b) => {
    if (a.fyStartYear !== b.fyStartYear) return b.fyStartYear - a.fyStartYear;
    return b.quarterNum - a.quarterNum;
  });
}

export function calculateAndPersistSixMonthAverages(records: MonthlyGradingRecord[]): MonthlyGradingRecord[] {
  const semesters = getSixMonthCumulativeGrading(records);
  const recordsMap = new Map<string, MonthlyGradingRecord>();
  records.forEach(r => recordsMap.set(r.id, { ...r }));

  semesters.forEach(sem => {
    const sumContractorScore = sem.records.reduce((acc, r) => acc + (typeof r.contractorScore === 'number' ? r.contractorScore : 80), 0);
    const avgContScore = Number((sumContractorScore / (sem.records.length || 1)).toFixed(1));

    const sumConsultantScore = sem.records.reduce((acc, r) => acc + (typeof r.consultantOverallScore === 'number' ? r.consultantOverallScore : 82.5), 0);
    const avgConsScore = Number((sumConsultantScore / (sem.records.length || 1)).toFixed(1));

    sem.records.forEach(r => {
      const rec = recordsMap.get(r.id);
      if (rec) {
        rec.sixMonthAverageContractorScore = avgContScore;
        rec.sixMonthAverageConsultantScore = avgConsScore;
        rec.semesterKey = sem.semesterKey;
        rec.semesterLabel = `${sem.fiscalYearLabel} ${sem.semesterLabel}`;
      }
    });
  });

  return Array.from(recordsMap.values());
}
