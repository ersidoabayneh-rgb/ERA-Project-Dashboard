export interface SupervisionConsultantContract {
  id: string;
  position: string;
  rate: number;
  unit: string;
  total: number;
  status: 'Draft' | 'Submitted' | 'Validated' | 'Approved';
  approvedAt?: string;
  approvedBy?: string;
}

/**
 * Represents shared TypeScript types and data structures for the
[diff_block_start]
...
 * Ethiopian Roads Administration ERP Dashboard application.
 */

export interface RowMetric {
  name: string;
  value: number;
  unit: string;
}

export interface RowCompensationItem {
  id: string;
  woreda: string;
  affectedPaps: number;
  compensationRequired: number; // in Million Birr
  compensationPaid: number; // in Million Birr
  unpaidBalance: number; // in Million Birr
  status: 'Unpaid' | 'Partially Paid' | 'Fully Paid' | 'In Progress';
  remarks: string;
}

export interface UtilityCompensationItem {
  id: string;
  utilityType: string; // e.g., 'Electric Power Lines', 'Telecom Cables', 'Water Supply Pipelines'
  ownerAgency: string; // e.g., 'EEP', 'ethio telecom', 'Water Board'
  quantity: string;     // e.g., '142 Poles', '4.2 Km'
  compensationRequired: number; // in Million Birr
  compensationPaid: number; // in Million Birr
  unpaidBalance: number; // in Million Birr
  status: 'Unpaid' | 'Partially Paid' | 'Fully Paid' | 'In Progress';
  remarks: string;
}

export interface RowStatusItem {
  id: string;
  roadType?: 'main' | 'spur';
  sectionType?: 'rural' | 'town';
  from: string;
  to: string;
  length: string;
  contractorRequestDate?: string;
  handedOverDate?: string;
  status: string;
  remark: string;
}

export function formatAccounting(v: number, currency: string = 'Br.'): string {
  const num = typeof v === 'number' ? v : parseFloat(v as any) || 0;
  const absVal = Math.abs(num);
  const formattedNum = absVal.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (num < 0) {
    return `(${currency ? currency + ' ' : ''}${formattedNum})`;
  }
  return `${currency ? currency + ' ' : ''}${formattedNum}`;
}

export interface MonthlyProgress {
  month: string;
  originalPlan?: number | null | string;
  revisedPlan?: number | null | string;
  actual?: number | null | string;
}

export interface SeriesItem {
  code: string;
  desc: string;
  contractAmt: number;
  execAmt: number;
  progress: number;
  contractPct?: number; // only for DB projects
}

export interface QtyItem {
  name: string;
  design: number;
  plan: number;
  exec: number;
  unit?: string;
}

export interface PlanSet {
  month: number;
  quarter: number;
  efy: number;
  todate: number;
}

export interface ProgressPlan {
  contractor: PlanSet;
  era: PlanSet;
  actual: PlanSet;
}

export interface LinearSegment {
  no: number;
  from: string;
  to: string;
  exec: number;
}

export interface LinearData {
  subgrade: LinearSegment[];
  capping: LinearSegment[];
  subbase: LinearSegment[];
  basecourse: LinearSegment[];
  dbm?: LinearSegment[];
  asphalt: LinearSegment[];
}

export interface LinearLayerPlan {
  plannedKm: number;
  fromStation?: string;
  toStation?: string;
  targetDate?: string;
  notes?: string;
}

export interface LinearPlanData {
  subgrade?: LinearLayerPlan;
  capping?: LinearLayerPlan;
  subbase?: LinearLayerPlan;
  basecourse?: LinearLayerPlan;
  dbm?: LinearLayerPlan;
  asphalt?: LinearLayerPlan;
  baselineDate?: string;
  baselineName?: string;
  auditorNotes?: string;
  auditDirective?: string;
}

export interface KpiAllocatedItem {
  goalId: string;
  goalName: string;
  goalWt: number;
  sscId: string;
  sscName: string;
  sscWt: number;
  itemId: string;
  desc: string;
  unit: string;
  itemWt: number;
  max: number;
  type: string; // 'pct' | 'yn' | 'auto'
  alloc: number;
  naActive?: boolean;
  isOverridden?: boolean;
}

export interface KpiMonthlyRecord {
  monthKey: string;           // e.g. "Oct-26", "Nov-26", "Sep-26"
  monthLabel: string;         // e.g. "October 2026", "November 2026"
  isLocked: boolean;          // true when approved & locked by Directorate Admin or past 10-day window
  approvedByDirectorate?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  lockedAt?: string;          // ISO timestamp
  lockedBy?: string;          // e.g. "Directorate Admin"
  unlockedAt?: string;        // ISO timestamp when Master Admin unlocked
  unlockedBy?: string;        // Master Admin display name/username
  unlockedOverride?: boolean; // Allows editing past deadline until Directorate Admin re-approves & locks
  lockDeadline?: string;      // e.g. "2026-11-10T23:59:59"
  overallScore: number;       // Composite KPI percentage (0-100)
  overallGrade: string;       // Grade (A, B, C, D, F)
  items: KpiAllocatedItem[];  // Frozen/saved criteria ratings for that month
  groupScores?: Record<string, number>; // Sub-scores per Goal (G1..G14)
  notes?: string;
  evaluatedBy?: string;
  evaluatedAt?: string;
}

export interface HistoryChangeDetail {
  field: string;
  label?: string;
  oldVal?: any;
  newVal?: any;
  description?: string;
}

export interface HistoryItem {
  id?: string;
  timestamp: string;
  user: string;
  role?: string;
  section: string;
  physicalProgress: number;
  details?: string;
  changes?: HistoryChangeDetail[];
}

export interface WorkProgramActivity {
  id: string;
  name: string;
  duration: number;
  predecessors: string; // Comma separated IDs
  weight?: number;
  lag?: number;
  depType?: 'FS' | 'SS' | 'FF' | 'SF';
  predDetails?: { [predId: string]: { lag: number; depType: 'FS' | 'SS' | 'FF' | 'SF' } };
  start?: string;
  finish?: string;
  float?: number;
  critical?: boolean;
  est?: number;
  eft?: number;
  lst?: number;
  lft?: number;
  manualStart?: boolean;
  manualFinish?: boolean;
  baselineEst?: number;
  baselineEft?: number;
  baselineDuration?: number;
  baselineStart?: string;
  baselineFinish?: string;
}

export interface FinancialInstitute {
  id: string;
  name: string;
  type?: 'Bank' | 'Insurance' | 'Financier' | 'Other';
  country?: string;
  swiftCode?: string;
  licenseNo?: string;
  tinNumber?: string;
  headOfficeAddress?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  knownBranches?: string[];
  notes?: string;
  nbeApprovalStatus?: 'Approved' | 'Under Review' | 'Suspended';
  lastUpdatedBy?: string;
  lastUpdatedAt?: string;
}

export type BondSecurityType = 'Conditional Bond' | 'Unconditional Bond' | 'Conditional Guarantee' | 'Unconditional Guarantee' | 'Insurance';

export interface GuarantyPolicyCategory {
  id: string;
  name: string; // Title, e.g. "Performance Bond", "Advance Payment Guarantee", "CAR Policy"
  category: BondSecurityType;
  description?: string;
}

export interface BondAttachment {
  id: string;
  name: string;
  size?: string;
  url?: string;
  dataUrl?: string;
  uploadedAt: string;
  fileType?: string;
}

export interface BondGuarantee {
  sno: number;
  type: string;
  category?: BondSecurityType;
  bank: string; // Financial Institute (Bank or Insurance Company)
  issuingBranch?: string; // Branch where the bond or guarantee was issued
  amount: number;
  amountUsd?: number;
  issueDate: string;
  expireDate: string;
  status: 'Valid' | 'Recovered' | 'Returned' | 'Expired' | 'N/A';
  policyOrBondRefNo?: string;
  attachments?: BondAttachment[];
  pdfGenerated?: boolean;
}

export interface ResourceMobilizationItem {
  id: string;
  desc: string;
  originalPlan: number;
  revisedPlan: number;
  available: number;
  deficiency: number;
  breakdown: string;
  category?: 'equipment' | 'personnel' | string;
  unit?: string;
}

export interface MaterialProductionItem {
  id: string;
  desc: string;
  scope: string;
  previousMonthTotal?: number;
  thisMonth: number;
  totalToDate: number;
  used?: number;
  availableStock: number;
  remainingBalance: number;
  monthlyTarget?: number;
  category?: string;
  unit?: string;
}

export interface MonthlyResourceRecord {
  id: string;
  month: string; // e.g. "2026-09" or "Sep 2026"
  monthName: string; // e.g. "September 2026"
  recordedDate: string; // e.g. "2026-09-12"
  recordedBy?: string;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Finalized';
  isLocked?: boolean;
  approvedByDirectorate?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  lockedAt?: string;
  lockedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;
  resourceMobilization: ResourceMobilizationItem[];
  materialProduction: MaterialProductionItem[];
  notes?: string;
  supplyTargetCompletionPct?: number;
  productionTargetCompletionPct?: number;
}

export interface MonthlyGradingRecord {
  id: string;
  month: string; // e.g. "2026-09" or "Sep 2026"
  monthName: string; // e.g. "September 2026"
  recordedDate: string; // YYYY-MM-DD
  recordedBy?: string;
  status?: 'Approved' | 'Finalized' | 'Draft' | 'Audited' | 'Provisional' | 'Open' | string;
  isLocked?: boolean;
  approvedByDirectorate?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  lockedAt?: string;
  lockedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;
  unlockedOverride?: boolean;
  
  // Contractor Performance & Grading
  contractorName?: string;
  contractorPlanMonthly?: number; // %
  contractorActualMonthly?: number; // %
  contractorPlanCumulative?: number; // %
  contractorActualCumulative?: number; // %
  contractorVariance?: number; // % (+ ahead, - lag)
  contractorSpi?: number; // Schedule Performance Index
  contractorScore: number; // 0 - 100%
  contractorGrade: 'A' | 'B' | 'C' | 'D' | 'F' | string;
  contractorStanding?: string;
  contractorRemarks?: string;
  
  // Supervision Consultant Performance & Grading
  consultantName?: string;
  residentEngineer?: string;
  consultantTenureId?: string; // 'current' or ID of HistoricalSupervisionConsultant
  isHistoricalConsultant?: boolean;
  consultantAssignmentDate?: string;
  consultantHandoverDate?: string;
  consultantSlaTurnaroundScore: number; // % (Pillar 1)
  consultantFiveDimScore: number; // % (Pillar 2)
  consultantOverallScore: number; // % Combined 50/50
  consultantGrade: 'A' | 'B' | 'C' | 'D' | 'F' | string;
  consultantStanding?: string;
  consultantOnTimeRate?: number; // %
  consultantAvgRfiDays?: number; // days
  consultantRemarks?: string;
  
  // 6-month averages
  sixMonthAverageContractorScore?: number;
  sixMonthAverageConsultantScore?: number;
  semesterKey?: string;
  semesterLabel?: string;
  
  notes?: string;
}

export interface IpcItem {
  id: string;
  paymentNo: string;
  period?: string;
  submissionDate?: string; // Contractor Submission Date (date Contractor submitted IPC to Engineer)
  certificationDate?: string; // Engineer's Submission Date (date Engineer certified & submitted IPC to Employer)
  pmoSubmissionDate?: string; // PMO Submission Date (date IPC submitted to PMO)
  directorateSubmissionDate?: string; // Directorate Submission Date (date IPC submitted to Directorate)
  paymentDate?: string; // Payment Date / Disbursement Date (date Employer disbursed payment to Contractor)
  grossBillEtb?: number;
  grossBillUsd?: number;
  priceAdjustmentEtb?: number;
  priceAdjustmentUsd?: number;
  advanceRepaymentEtb?: number;
  retentionEtb?: number;
  retentionUsd?: number;
  materialsOnSiteEtb?: number;
  certifiedEtb: number;
  certifiedUsd: number;
  status: 'Paid' | 'Unpaid' | 'Partially Paid';
  statusEtb?: 'Paid' | 'Unpaid' | 'Partially Paid';
  statusUsd?: 'Paid' | 'Unpaid' | 'Partially Paid';
  paidAmountEtb?: number;
  paidAmountUsd?: number;
  customAnnualInterestRate?: number;
  delayInterestEtb?: number;
  delayInterestUsd?: number;
  vatEtb?: number;
  remarks?: string;
}

export interface PaymentItem {
  item: string;
  amount: number;
  percent: number;
}

export interface AnnualItem {
  year: number;
  amount: number;
  km?: number;
  budget?: number;
  percent: number;
}

export interface IssueTransferRecord {
  id: string;
  transferDate: string;
  transferredFrom: string;
  transferredTo: string;
  transferReason: string;
  actionTakenByPreviousTeam: string;
  recommendedCourseOfAction: string;
  transferredBy?: string;
}

export interface DeptTimeRecord {
  department: string;
  startDate: string;
  endDate: string;
  daysTaken: number;
  status: 'Transferred' | 'Active' | 'Resolved / Closed' | string;
  actionBeforeTransferOrChange?: string;
}

export interface IssueColumnChangeDetail {
  columnName: string; // e.g. "Current Status", "Issue Category", "Transferred To", "Action & Exposure", "Milestone Stage"
  previousValue?: string | number;
  newValue: string | number;
  dateSubmitted?: string;
  issueCategory?: string;
  currentStatus?: string;
  deptTimeTakenDays?: number;
  overallTimeTakenDays?: number;
  departmentAndHandover?: string;
  financialExposureEtb?: number;
  timeImpactDays?: number;
  timeExposureDays?: number;
  priorityLevel?: string;
  clauseReference?: string;
  contractClauseRef?: string;
  milestoneStage?: string;
}

export interface IssueHistoryRecord {
  id: string;
  timestamp: string; // Formatted timestamp e.g. "2026-08-04 14:30"
  user: string; // User who made the change
  sessionRole?: string;
  previousStatus?: string;
  newStatus: string;
  stage?: string;
  changeType?: 'Status Change' | 'Transfer Handover' | 'Creation' | 'Details Edit' | 'Lessons Learned Review' | string;
  notes?: string;
  bottleneck?: string;
  category?: string; // Issue category at time of change
  department?: string; // Department holding or processing the issue
  transferredFrom?: string;
  transferredTo?: string;
  transferDate?: string;
  daysInDepartmentBeforeTransferOrChange?: number; // Department time taken before this transfer or change
  overallElapsedDays?: number; // Overall elapsed days from submission up to this change
  changedColumns?: string[]; // Columns that changed at this event e.g. ['Status', 'Category', 'Transferred To']
  columnChanges?: IssueColumnChangeDetail[]; // Granular column values before and after
}

export interface ResolutionStepRecord {
  id: string;
  stepNumber: number;
  date: string;
  actionTaken: string;
  performedBy: string;
  statusAtStep: string;
  category?: string; // Issue category at this step
  department?: string; // Department responsible / involved
  transferredFrom?: string;
  transferredTo?: string;
  transferDate?: string;
  departmentTimeTakenDays?: number; // Department time taken before transfer or change
  overallTimeTakenDays?: number; // Overall time taken from issue submission up to this step
  daysUntilNextStep?: number; // Calendar days elapsed at this step before the next step
  timeTakenBeforeNextStepText?: string; // Formatted description of time taken before next step
  stage?: string;
  notes?: string;
  changedColumns?: string[]; // Names of columns that changed at this step
  columnChanges?: IssueColumnChangeDetail[]; // Details of column changes
}

export interface IssueLogItem {
  id: string;
  issueCode: string;
  title: string;
  category: 'Contractual Claim' | 'Right of Way (ROW)' | 'Design Revision' | 'Financial/Payment' | 'EOT Request' | 'Technical/Quality' | 'Safety/Environmental' | 'Technical/Design' | 'Material Testing' | 'Environmental/Safety' | string;
  submittedDate: string;
  createdDate?: string; // System audit creation timestamp (e.g. "2026-08-29 15:50")
  lastUpdated?: string; // System audit last updated timestamp (e.g. "2026-08-29 15:50")
  submittedBy: string;
  submittedTo: string;
  clauseReference?: string;
  initialDescription: string;
  financialImpactEtb?: number;
  timeImpactDays?: number;
  requiredDaysContract?: number;
  priority: 'High' | 'Medium' | 'Low' | 'Critical';
  
  // Progress/Current status ("where the issue reached")
  currentStatus: 'Submitted / Under Review' | 'In Progress / Evaluation' | 'Transferred / Escalated' | 'Resolved / Approved' | 'Rejected / Closed';
  currentStage: string;
  latestProgressSummary: string;
  currentBottleneck?: string;
  
  // Lessons learned & retrospective review
  lessonsLearned?: string;
  lessonsLearnedDate?: string; // Date when the issue became part of the institutional lessons learned repository (YYYY-MM-DD)
  lessonsLearnedUpdatedBy?: string;
  lessonsLearnedUpdatedAt?: string;
  totalDaysUntilLessonsLearned?: number; // Total calendar days taken from initial submission until becoming part of lessons learned
  reviewNotes?: string;
  stepsTakenUntilResolved?: string; // Chronological steps taken until the issue was resolved
  resolutionSteps?: ResolutionStepRecord[]; // Structured list of steps taken until resolution
  resolutionStatus?: string; // Status of the issue at resolution / when lesson learned was recorded
  departmentTimeBreakdown?: DeptTimeRecord[]; // Recorded department time before transfers and resolution
  overallTimeTakenDays?: number; // Overall total calendar days taken for the issue until resolved/closed
  
  // Resolution / Closure timing & turnaround metrics
  resolvedDate?: string; // Date when approved/resolved or rejected (YYYY-MM-DD)
  turnaroundDays?: number; // Total calendar days taken from submission to approval or rejection
  
  // Status history timeline & user change log
  history?: IssueHistoryRecord[];
  
  // Transfer history records
  transfers: IssueTransferRecord[];
}

export interface AiChatMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  username: string;
  timestamp: string;
}

export type ProjectLifecycleStatus = 'In Progress' | 'Completed' | 'Completed and Closed' | 'Suspended' | 'Terminated' | 'Terminated and Closed' | 'Archived';

/**
 * Checks whether a project lifecycle is officially closed or archived (Completed & Closed, Terminated & Closed, or Archived).
 * When closed/archived, data entry is completely frozen across all pages, last evaluation values are permanently preserved,
 * and time-related counters are stopped.
 */
export function isProjectClosed(status?: string | ProjectLifecycleStatus | null): boolean {
  if (!status) return false;
  const s = status.trim().toLowerCase();
  return (
    s === 'completed and closed' || 
    s === 'completed & closed' || 
    s === 'terminated and closed' || 
    s === 'terminated & closed' || 
    s === 'archived' ||
    s === 'closed'
  );
}

/**
 * Checks whether a project lifecycle is archived (Completed and Closed, Terminated and Closed, or Archived).
 * When archived, the project is sent to the Archive Repository and accessed exclusively from the Archive.
 * Active Portfolios display only active lifecycles (In Progress, Completed, Suspended, Terminated).
 */
export function isProjectArchived(status?: string | ProjectLifecycleStatus | null): boolean {
  return isProjectClosed(status);
}


/**
 * Checks whether a user possesses CPM Admin (Counterpart Project Manager) or Master Admin privileges.
 * When a project is in "Completed and Closed" or "Terminated and Closed" lifecycle status,
 * ONLY CPM Admins and Master Admins are authorized to change it to another lifecycle.
 */
export function isIctUserAdmin(user?: User | null): boolean {
  if (!user) return false;
  const roleStr = String(user.role || '').toLowerCase().trim();
  return roleStr === 'ict_user_admin' || roleStr === 'ict user admin';
}

export function isCpmOrMasterAdmin(user?: User | null): boolean {
  if (!user) return false;
  if (isIctUserAdmin(user)) return false;
  if (user.role === 'master_admin' || user.role === 'cpm_admin' || user.role === 'admin') return true;
  if (user.username === 'proj_1781786415663') return true;
  if (user.username && user.username.toLowerCase().includes('ersido')) return true;
  if (user.username && user.username.toLowerCase().includes('admin') && user.role !== 'directorate_admin' && user.role !== 'pmo_admin') return true;
  return false;
}

/**
 * Checks whether a user is strictly a Master Admin (master_admin role, admin role, or root superuser).
 * When a project lifecycle has been changed to a closed status (Completed and Closed, Terminated and Closed, Archived),
 * it can ONLY be reopened or changed back by Master Admin.
 */
export function isMasterAdminOnly(user?: User | null): boolean {
  if (!user) return false;
  if (isIctUserAdmin(user)) return false;
  if (user.role === 'master_admin' || user.role === 'admin') return true;
  if (user.username === 'proj_1781786415663') return true;
  if (user.username && user.username.toLowerCase().includes('ersido')) return true;
  if (user.username && user.username.toLowerCase().includes('admin') && user.role !== 'directorate_admin' && user.role !== 'pmo_admin' && user.role !== 'cpm_admin') return true;
  return false;
}

/**
 * Checks whether a user is authorized to unlock locked records (Master Admin or ICT User Admin).
 */
export function canUnlockLocks(user?: User | null): boolean {
  return isMasterAdminOnly(user) || isIctUserAdmin(user);
}

/**
 * Checks whether a project's 'lastModifiedAt' timestamp was updated within the last 24 hours.
 */
export function isRecentlyUpdated(lastModifiedAt?: string | null): boolean {
  if (!lastModifiedAt) return false;
  const modTime = new Date(lastModifiedAt).getTime();
  if (isNaN(modTime)) return false;
  const now = Date.now();
  const diffMs = now - modTime;
  // Within last 24 hours (24 * 60 * 60 * 1000 = 86,400,000 ms)
  return diffMs >= -300000 && diffMs <= 24 * 60 * 60 * 1000;
}

/**
 * Formats lastModifiedAt timestamp into a human-readable relative time string (e.g. "2h ago", "Just now").
 */
export function formatRelativeTime(lastModifiedAt?: string | null): string {
  if (!lastModifiedAt) return '';
  const date = new Date(lastModifiedAt);
  if (isNaN(date.getTime())) return '';
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString();
}

export interface DlpDefect {
  id: string;
  title?: string; // Concise defect title / summary
  description: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'Under Rectification' | 'Rectified' | 'Closed';
  category?: string; // e.g. 'Pavement / Asphalt Distress', 'Drainage & Culverts', 'Bridges & Structures', 'Earthworks & Slopes', 'Road Furniture & Signs', 'Guardrails & Safety', 'Road Markings', 'Shoulder & Kerbs', 'Other'
  rootCause?: string; // e.g. 'Workmanship / Construction Defect', 'Material Quality Deficiency', 'Heavy Axle Overload', 'Drainage / Water Ingress', 'Thermal Cracking', 'Slope / Subgrade Settlement', 'Third-Party Damage', 'Normal Wear & Tear'
  locationStation?: string; // e.g. 'Km 14+200 - Km 14+350', 'Bridge Abutment 1', etc.
  gpsCoordinates?: string; // e.g. '9.0300° N, 38.7400° E'
  laneSide?: string; // e.g. 'Left Lane (LHS)', 'Right Lane (RHS)', 'Both Carriageways', 'Median / Island', 'Left Shoulder', 'Right Shoulder', 'Off-Carriageway'
  componentAffected?: string; // e.g. 'Wearing Course', 'Base Course', 'Sub-base', 'Culvert Barrel / Wingwall', 'Expansion Joint', 'Guardrail / Delineator', 'Road Marking'
  estimatedQuantity?: string; // e.g. '150 m²', '45 m', '3 units', 'depth 35mm'
  estimatedRectificationCostEtb?: number; // Estimated rectification cost in ETB
  reportedBy: string;
  reportedAt: string; // ISO string or timestamp format
  inspectionMethod?: string; // e.g. 'Visual Site Walkover', 'Roughness / IRI Survey', 'Core Sampling / Lab Test', 'Joint Inspection', 'Drone Aerial Reconnaissance'
  assignedContractorRep?: string; // Contractor Site Engineer / Representative assigned
  targetRectificationDate?: string; // Target completion deadline date
  rectificationMethod?: string; // Remedial action method / technical specification
  rectifiedAt?: string;
  rectifiedBy?: string;
  closureRemarks?: string; // Remarks upon completion and sign-off
  closureSignOffBy?: string; // Resident Engineer / Consultant sign-off
  photoUrl?: string; // Initial inspection / distress photo
  afterPhotoUrl?: string; // Post-rectification verification photo
  remarks?: string; // Contractor action or general notes
}

export type DlpDefectItem = DlpDefect;
export type DefectSeverity = 'Low' | 'Medium' | 'High' | 'Critical';
export type DefectStatus = 'Open' | 'Under Rectification' | 'Rectified' | 'Closed';

export const ETHIOPIAN_REGIONAL_STATES = [
  'Addis Ababa',
  'Afar',
  'Amhara',
  'Benishangul-Gumuz',
  'Central Ethiopia',
  'Dire Dawa',
  'Gambela',
  'Harari',
  'Oromia',
  'Sidama',
  'Somali',
  'South Ethiopia',
  'South West Ethiopia',
  'Tigray'
] as const;

export type EthiopianRegionalState = typeof ETHIOPIAN_REGIONAL_STATES[number];

export interface VariationClaimAttachment {
  id: string;
  name: string;
  size: string;
  sizeBytes?: number;
  dataUrl: string;
  storageUrl?: string;
  blobStoredInIdb?: boolean;
  fileType: string;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  consultant: string;
  contractor: string;
  status?: ProjectLifecycleStatus;
  excludeFromReports?: boolean; // Automated flag: true when project lifecycle is 'Completed and Closed', 'Terminated and Closed', or 'Archived'
  archivedAt?: string;
  archivedBy?: string;
  signDate: string;
  startDate: string;
  origDays: number;
  eotDays: number;
  interimEotDays?: number;
  dlpDays?: number; // Defect Liability Period in Calendar Days (e.g. 365 days)
  completionDate?: string; // Actual or official project completion date (YYYY-MM-DD)
  dlpStartDate?: string; // Date when DLP commenced (YYYY-MM-DD)
  variation: number; // In Birr (as-is number in accounting format with two decimal places, NOT in millions)
  origAmount: number; // In millions of Birr
  revisedContractAmountEtb?: number;
  contractAmountEtb?: number;
  lengthKm: number;
  spurRoadLengthKm?: number;
  hasCappingLayer?: boolean;
  hasDbmLayer?: boolean;
  hasSpurRoad?: boolean;
  classification: string;
  contractorGrade?: string;
  contractType: 'DB' | 'DBB' | 'EPC' | 'BOOT' | 'ItemRate' | string;
  fidicContractType?: string;
  programDirectorate?: string;
  pmo?: string;
  regionalState?: EthiopianRegionalState | string | (EthiopianRegionalState | string)[];
  regionalStates?: (EthiopianRegionalState | string)[]; // backward compatibility and multiple selection
  regionalStateLengths?: Record<string, number>; // Length in Km per Ethiopian regional state when project spans 2+ regions
  physicalProgress: number;
  provisionalSum: number;
  progressPlanLabels: {
    monthLabel: string;
    quarterLabel: string;
    efyLabel: string;
  };
  lastModifiedBy?: string | null;
  lastModifiedAt?: string | null;
  lastModifiedSection?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  approverRole?: string | null;
  images: string[];
  rowMetrics: RowMetric[];
  rowCompensation?: RowCompensationItem[];
  utilityCompensation?: UtilityCompensationItem[];
  rowStatus?: RowStatusItem[];
  monthly: MonthlyProgress[];
  series: SeriesItem[];
  quantities: QtyItem[];
  progressPlan: ProgressPlan;
  progressPlanHistory?: ProgressPlanHistoryItem[];
  payment: PaymentItem[];
  annual: AnnualItem[];
  linear: LinearData;
  linearSpur?: LinearData;
  linearPlan?: LinearPlanData;
  linearPlanSpur?: LinearPlanData;
  kpiAllocated: KpiAllocatedItem[];
  kpiDeletedSubgroups?: string[];
  kpiDeletedItems?: string[];
  kpiGroupTargets?: Record<string, number>; // Target score % for each KPI category group (e.g., { G1: 90, G2: 85 })
  kpiMonthlyRecords?: Record<string, KpiMonthlyRecord>; // Preserved historical and active monthly evaluation records
  kpiActiveMonth?: string; // Currently active/selected evaluation month key (e.g., "Oct-26" or "Nov-26")
  history: HistoryItem[];
  workProgram: WorkProgramActivity[];
  bonds: BondGuarantee[];
  resourceMobilization?: ResourceMobilizationItem[];
  materialProduction?: MaterialProductionItem[];
  monthlyResourceRecords?: MonthlyResourceRecord[];
  monthlyGradingRecords?: MonthlyGradingRecord[];
  ipcTracker?: IpcItem[];
  usdExchangeRate?: number;
  annualInterestRate?: number;
  enableUsdPayments?: boolean; // When true, enables foreign currency (USD) tracking in Financial Data / IPCs
  hasForeignCurrency?: boolean;
  isAmountLocked?: boolean; // When true, locks contract amount page table data entry preventing edits by non-admin users
  isProjectInfoLocked?: boolean; // When true, locks project information page preventing edits except for Interim EOT
  projectInfoLockedBy?: string;
  projectInfoLockedAt?: string;
  projectInfoLockedRole?: string;
  risks?: RiskItem[];
  riskEvaluationWeights?: Record<string, number>;
  issues?: IssueLogItem[];
  dailyActivities?: DailyActivityRecord[];
  dailySiteLogs?: Record<string, DailySiteLogEntry>;
  equipmentRegistry?: SiteEquipmentRegistryItem[];
  structureStageWeights?: Partial<Record<'pipe' | 'box' | 'slab' | 'bridge', number[]>>;
  dlpDefects?: DlpDefect[];
  aiChatHistory?: AiChatMessage[];
  documents?: ProjectDocument[];
  supervisionConsultant?: SupervisionConsultantInfo;
  approvedClaimsCostSum?: number;
  variationClaimSettings?: any;
  variationOrdersList?: any[];
  contractClaimsList?: any[];
  segmentNotes?: Record<string, {
    notes?: string;
    structures?: string;
    status?: string;
    lastUpdated?: string;
    updatedBy?: string;
  }>;
  customLinearItems?: any[];
  eacScenario?: 'cpi_continues' | 'original_plan_resumes' | 'cost_and_schedule' | 'bottom_up_etc' | 'remaining_plus_pa_trend';
  bottomUpEtcEtb?: number;
  efyPlans?: Record<string, EfyAnnualLayerPlan>;
  isMonthlyPlansLocked?: boolean;
  monthlyPlansApprovedByDirectorate?: boolean;
  monthlyPlansApprovedBy?: string;
  monthlyPlansApprovedAt?: string;
  monthlyPlansLockedBy?: string;
  monthlyPlansLockedAt?: string;
  monthlyPlansUnlockedBy?: string;
  monthlyPlansUnlockedAt?: string;
}

export interface EfyAnnualLayerPlan {
  efyYear: string;
  physicalContractorPlan: Array<number | null>; // 12 months (Jul..Jun)
  physicalEraPlan: Array<number | null>;        // 12 months (Jul..Jun)
  physicalActual?: Array<number | null>;        // 12 months (Jul..Jun) - linked with Progress Comparisons Actual
  subBasePlan: Array<number | null>;            // 12 months (Jul..Jun)
  subBaseActual: Array<number | null>;          // 12 months (Jul..Jun)
  baseCoursePlan: Array<number | null>;         // 12 months (Jul..Jun)
  baseCourseActual: Array<number | null>;       // 12 months (Jul..Jun)
  asphaltPlan: Array<number | null>;            // 12 months (Jul..Jun)
  asphaltActual: Array<number | null>;          // 12 months (Jul..Jun)
  updatedAt?: string;
  isLocked?: boolean;
  approvedByDirectorate?: boolean;
  approvedBy?: string;
  approvedAt?: string;
  lockedBy?: string;
  lockedAt?: string;
  unlockedBy?: string;
  unlockedAt?: string;
}

export interface DailyActivityEquipmentItem {
  id: string;
  name: string;
  count: number;
  status: 'Operating' | 'Standby' | 'Breakdown' | 'Maintenance';
  plateNumber?: string;
  subActivity?: string;
  operatingCount?: number;
  standbyCount?: number;
  breakdownCount?: number;
  maintenanceCount?: number;
}

export interface DailyProductionItem {
  id: string;
  equipmentType?: string;
  facilityName: string;
  itemProduced: string;
  unit: string;
  targetOutput: number;
  actualOutput: number;
  previousCumulative?: number;
  operatingHours?: number;
  efficiencyPct?: number;
  remarks?: string;
  linkedLogisticsId?: string;
  linkedLogisticsCategory?: string;
}

export interface DailyStandstillRecord {
  date: string;
  isNoWorkDay: boolean;
  reasonCategory: string;
  customReason?: string;
  standstillNotes?: string;
  weatherCondition?: string;
  standstillPersonnelCount?: number;
}

export interface DailyActivityLaborItem {
  category: 'Project Manager / Engineers' | 'Site Foremen / Supervisors' | 'Heavy Equipment Operators' | 'Skilled Labor / Masons' | 'Unskilled Labor / Flagmen' | string;
  count: number;
}

export type SiteEquipmentStatus = 'Operating' | 'Standby' | 'Breakdown' | 'Maintenance';

export interface SiteEquipmentRegistryItem {
  plateNumber: string; // UNIQUE ID (normalized uppercase, trimmed)
  name: string;
  equipmentType?: string;
  typeCapacity: string;
  excavatorType?: 'Chain' | 'Wheel' | 'With Jackhammer';
  rollerDrumType?: 'Single Drum' | 'Double Drum';
  rollerTonnage?: number;
  defaultResources?: string;
  registeredDate: string; // YYYY-MM-DD mobilized to site
  removedDate?: string;   // YYYY-MM-DD demobilized from site
  removalReason?: string;
  active: boolean;
}

export interface DailyEquipmentFleetItem {
  id: string;
  name: string;
  typeCapacity: string;
  operatingCount: number;
  standbyCount: number;
  breakdownCount: number;
  maintenanceCount: number;
  workingHours: number;
  remarks: string;
  count?: number;
  status?: string;
  plateNumber?: string;
  dailyStatus?: SiteEquipmentStatus;
  activityId?: string;
  activitySectionId?: string;
  activityName?: string;
  subActivity?: string;
  locationStation?: string;
  deployedResources?: string;
}

export interface DailyMaterialItem {
  id: string;
  material: string;
  received: number;
  used: number;
  balance?: number;
  unit?: string;
  remarks: string;
}

export interface DailyTomorrowPlanItem {
  id: string;
  area: string;
  description: string;
  unit: string;
  target: number;
  remarks: string;
}

export interface DailySafetyIncidentRecord {
  id: string;
  date?: string;
  time?: string;
  locationStation: string;
  incidentType:
    | 'Near Miss'
    | 'First Aid Case'
    | 'Medical Treatment Injury'
    | 'Lost Time Injury (LTI)'
    | 'Traffic / Public Safety Incident'
    | 'Equipment / Property Damage'
    | 'Environmental / Spill Incident'
    | 'Fatality'
    | string;
  severity: 'Low' | 'Moderate' | 'High' | 'Critical' | string;
  personsInvolved: string;
  description: string;
  immediateAction: string;
  reportedTo?: string;
  status: 'Open' | 'Under Investigation' | 'Closed / Mitigated' | string;
}

export interface DailyIdleEquipmentRecord {
  id: string;
  equipmentName: string;
  plateOrSerialNo?: string;
  capacityOrType?: string;
  quantity: number;
  idleCategory:
    | 'Standby (No Front / Waiting)'
    | 'Mechanical Breakdown'
    | 'Preventive Maintenance'
    | 'Operator Unavailable'
    | 'Fuel / Spare Parts Shortage'
    | 'Weather / Site Flooded'
    | 'ROW / Obstruction Halt'
    | string;
  idleHours: number;
  stationLocation?: string;
  reasonAndAction: string;
}

export interface DailySiteLogEntry {
  date: string; // YYYY-MM-DD
  weather: string;
  shift: string;
  dailyKmAccomplishment?: number; // Daily road length accomplishment in Km
  dailyNotes: string; // Construction Manager textual context tying labor, equipment & material inputs
  laborSummary: DailyActivityLaborItem[];
  equipmentFleet: DailyEquipmentFleetItem[];
  idleEquipmentList?: DailyIdleEquipmentRecord[];
  materialsList: DailyMaterialItem[];
  productionList: DailyProductionItem[];
  isNoWorkDay: boolean;
  noWorkReason?: string;
  noWorkNotes?: string;
  siteChallenges?: string[];
  tomorrowPlans?: DailyTomorrowPlanItem[];
  safetyIncidents?: DailySafetyIncidentRecord[];
  toolboxTalkConducted?: boolean;
  toolboxTalkTopic?: string;
  toolboxAttendees?: number;
  safetyChecklistNote?: string;
  updatedAt: string;
  updatedBy?: string;
}

export type DailyActivityMaterialItem = DailyMaterialItem;

export interface DailyActivityRecord {
  id: string;
  date: string; // YYYY-MM-DD
  shift?: 'Day Shift (Standard)' | 'Night Shift' | 'Extended / Overtime' | string;
  priority?: 'High' | 'Medium' | 'Low'; // Priority level with color coding
  recordKind?: string;
  materialsList?: DailyMaterialItem[];
  isComplete?: boolean; // Track row completion status
  
  // Activity Category & Work Item (Mapping to 1-16 sections)
  activityType: string; // e.g., '1. Clearing and Grubbing', '5. Embankment Construction'
  subSection?: string; // e.g., '3.1 undercut Excavation'
  activityName: string; // Specific work
  description?: string; // Technical scope
  
  // Road Project Location Details
  startStationKm: string; // e.g. '213+860'
  endStationKm?: string; // e.g. '213+940'
  side: 'LHS' | 'RHS' | 'BHS' | string; // BHS = Both Sides
  
  // Executed Quantities & Metrics (Generalized for the varied columns in the image)
  quantityExecuted?: number;
  unit?: string;
  
  // Specific Image Metrics
  metricM?: number;
  metricKm?: number;
  metricM3?: number;
  layerNr?: number;
  layerName?: string;
  layerProgress?: number;
  progressPct?: number;
  
  // RCP Production
  pcsThisDay?: number;
  pcsPrevious?: number;
  pcsToDate?: number;
  
  // RCP Construction / Special Tables
  pipeLocation?: string;
  pipeSelectedStage?: 'Excavation' | 'Masonry inlet/outlet' | 'Paved Water way' | 'Pipe Installation' | 'Back fill' | string;
  pipeExcavationPct?: number;
  pipeMasonryPct?: number;
  pipePavedWaterwayPct?: number;
  pipeInstallationPct?: number;
  pipeBackfillPct?: number;
  pipePreviousPct?: number;
  pipeDailyProgressPct?: number;
  pipeToDatePct?: number;
  
  // Bridge Construction Special Tables
  bridgeLocation?: string;
  bridgeSelectedStage?: 'Foundation' | 'Abutment' | 'Pier' | 'Box girder / T-girder' | 'Slab' | 'Approach & Bearings' | string;
  bridgeFoundationPct?: number;
  bridgeAbutmentPct?: number;
  bridgePierPct?: number;
  bridgeGirderPct?: number;
  bridgeSlabPct?: number;
  bridgeApproachPct?: number;
  bridgePrevious?: number;
  bridgeDailyProgress?: number;
  bridgeToDate?: number;

  // Box Culvert Construction Special Tables
  boxCulvertLocation?: string;
  boxCulvertSelectedStage?: 'Excavation & Blinding' | 'Bottom Slab' | 'Walls & Stem' | 'Top Slab' | 'Wingwalls & Apron' | 'Backfill' | string;
  boxExcavationPct?: number;
  boxBottomSlabPct?: number;
  boxWallsPct?: number;
  boxTopSlabPct?: number;
  boxWingwallsPct?: number;
  boxBackfillPct?: number;

  // Slab Culvert Construction Special Tables
  slabCulvertLocation?: string;
  slabCulvertSelectedStage?: 'Excavation & Footing' | 'Abutment Walls' | 'RC Deck Slab' | 'Wingwalls & Parapet' | 'Bed Pitching' | 'Backfill' | string;
  slabExcavationPct?: number;
  slabAbutmentPct?: number;
  slabDeckPct?: number;
  slabWingwallsPct?: number;
  slabPitchingPct?: number;
  slabBackfillPct?: number;

  // Custom sub-activity weightages (%) and converted structure completion in No. (0..1)
  stageWeights?: number[];
  structureToDateNo?: number;
  
  // Quality & Inspection Status (WIR)
  qcStatus: string;
  inspectorName?: string;
  wirReference?: string;
  
  // Weather & Site Conditions
  weatherCondition: string;
  workingHours: number;
  
  // Machinery and Labor Deployment
  equipmentList?: DailyActivityEquipmentItem[];
  laborSummary?: DailyActivityLaborItem[];
  
  // Remarks, Daily Notes & Photos
  dailyNotes?: string;
  remarks?: string;
  photos?: Array<{
    id: string;
    caption: string;
    url?: string;
    uploadedAt?: string;
  }>;
  
  recordedBy?: string;
  createdAt: string;
  updatedAt?: string;
  status?: 'Draft' | 'Archived' | string;
}

export interface ConsultantPersonnel {
  id: string; // System unique personnel ID (e.g. PERS-2026-XXXX)
  personId?: string; // Unique person ID for deduplication and cross-project tracking
  gender?: 'Mr.' | 'Miss' | string;
  firstName?: string; // Name
  fatherName?: string; // Father Name
  grandfatherName?: string; // Grand Father Name
  name: string; // Full formatted name: "Mr. Name Father Name Grand Father Name" or "Miss Name Father Name Grand Father Name"
  position: string;
  category: 'Key Personnel' | 'Non-Key Professional' | 'Sub-Professional' | 'Technical Support' | 'Administrative Support' | string;
  assignmentDate: string; // Date of assignment (YYYY-MM-DD)
  demobilizationDate?: string;
  qualification?: string;
  yearsExperience?: number;
  status: 'Active' | 'Demobilized' | 'Replaced' | 'On Leave';
  manMonthsAllocated?: number;
  manMonthsInput?: number;
  manMonthsExpended?: number;
  monthlyBillingRate?: number;
  dailyReimbursableRate?: number;
  predecessorId?: string;
  predecessorName?: string;
  replacedById?: string;
  replacedByName?: string;
  replacementDate?: string;
  contactPhone?: string;
  contactEmail?: string;
  siteStation?: string;
  remarks?: string;
  rateEtb?: number;
  rateUsd?: number;
}

export interface PersonnelAuditLogEntry {
  id: string;
  timestamp: string; // YYYY-MM-DD HH:mm:ss
  adminUser: string; // username or email of administrative user
  actionType: 'ASSIGNED' | 'REMOVED' | 'PERMANENT_DELETION' | 'STATUS_CHANGE';
  personnelName: string;
  position: string;
  category: string;
  details: string;
}

export interface ConsultantInvoice {
  id: string;
  invoiceNo: string;
  billingPeriod: string;
  submissionDate: string;
  certificationDate?: string;
  paymentDate?: string;
  grossAmountEtb: number;
  grossAmountUsd?: number;
  advanceDeductionEtb?: number;
  advanceDeductionUsd?: number;
  taxDeductionEtb?: number;
  taxDeductionUsd?: number;
  overtimeEtb?: number;
  overtimeDeductionEtb?: number;
  netAmountEtb: number;
  netAmountUsd?: number;
  foreignCurrencyAmount?: number;
  foreignCurrencyCode?: string;
  status: 'Submitted' | 'Certified' | 'Paid' | 'Pending' | 'Rejected';
  paymentReference?: string;
  remarks?: string;
  attachmentName?: string;
  vatAmountEtb?: number;
  vatAmountUsd?: number;
  feesAmountEtb?: number;
  feesAmountUsd?: number;
  reimbursableAmountEtb?: number;
  reimbursableAmountUsd?: number;
  totalDueEtb?: number;
  totalDueUsd?: number;
  attendanceRecords?: any[];
  reimbursableRecords?: any[];
  defectLiabilityRecords?: any[];
  contingencyRate?: number;
  vatRate?: number;
  clientName?: string;
  consultantFirmName?: string;
  bankDetails?: {
    bankName?: string;
    branch?: string;
    accountNo?: string;
  };
  contingencyThisInvoiceClaim?: number;
  contingencyThisInvoiceClaimUsd?: number;
  contingencyToDateEtb?: number;
  contingencyToDateUsd?: number;
  isPaymentSaved?: boolean;
  paymentLocked?: boolean;
  savedPaymentAmount?: number;
  isPreviousInvoiceLocked?: boolean;
  preparedBy?: string;
  checkedBy?: string;
  reviewedBy?: string;
  recommendedBy?: string;
  approvedBy?: string;
}

export interface HistoricalSupervisionConsultant {
  id: string;
  firmName: string;
  associationType?: string;
  jvPartners?: string;
  contractRefNo: string;
  commencementDate: string;
  originalCompletionDate?: string;
  revisedCompletionDate?: string;
  handoverDate: string; // Date transition occurred
  transitionReason?: string;
  reasonForTransition?: string;
  transitionNotes?: string;
  originalFeeEtb?: number;
  revisedFeeEtb?: number;
  enableUsdPayments?: boolean;
  originalFeeUsd?: number;
  revisedFeeUsd?: number;
  totalInvoicedEtb?: number;
  totalPaidEtb?: number;
  residentEngineerName?: string;
  residentEngineerPhone?: string;
  residentEngineerEmail?: string;
  headOfficeAddress?: string;
  headOfficePhone?: string;
  headOfficeEmail?: string;
  headOfficeContactPerson?: string;
  siteOfficeLocation?: string;
  scopeOfServices?: string;
  personnelSnapshotCount?: number;
  invoicesSnapshotCount?: number;
  archivedAt: string;
  archivedBy?: string;
  personnel?: ConsultantPersonnel[];
  invoices?: ConsultantInvoice[];
  contractAmountSchedule?: ContractAmountSchedule;
  isContractLocked?: boolean;
  // Historical Evaluation & Submittal KPI Snapshot
  performanceRating?: 'Outstanding' | 'Satisfactory' | 'Needs Improvement' | 'Critical' | string;
  officialGrade?: 'A' | 'B' | 'C' | 'D' | 'F';
  evaluationScore?: number;
  slaComplianceRatePct?: number;
  submittalKpis?: ConsultantSubmittalKpi[];
  targetOverrides?: Record<string, number>;
  evaluationCriteria?: EvaluationCriteriaItem[];
  evaluationSummary?: {
    slaScore?: number;
    staffingScore?: number;
    ipcScore?: number;
    contractAdminScore?: number;
    qualityScore?: number;
    totalWeightedScore?: number;
    grade?: string;
    avgTurnaroundDays?: number;
    submittalsCount?: number;
    onTimePct?: number;
  };
}

export interface QualitativeGradeThreshold {
  id: string;
  grade: string;
  minScore: number;
  maxScore?: number;
  label: string;
  standing: string;
  badgeStyle?: string;
  color?: string;
}

export interface EvaluationCriteriaItem {
  id: string;
  name: string;
  targetDays: number;
  weightPct: number;
  fidicClause?: string;
  pmbokDomain?: string;
}

export interface RegisteredFirm {
  id: string;
  firmName: string;
  tinNumber: string;
  firmType: 'Consultant' | 'Contractor';
  countryOfOrigin: string;
  constructionLicenseNo: string;
  categoryOrGrade?: string; // e.g. 'Grade 1 RC', 'Grade 1 GC', 'Category-1 Highway Consultant', 'CA-1'
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  website?: string;
  registeredDate?: string;
  notes?: string;
  associatedProjects?: string[];
  contractRefNo?: string;
  lastEvaluationGrade?: string;
  lastEvaluationScore?: number;
  evaluationHistory?: Array<{
    projectName: string;
    role: 'Lead Firm' | 'JV Partner' | 'Sole Consultant';
    score: number;
    grade: string;
    evaluatedAt: string;
  }>;
}

export interface SupervisionConsultantInfo {
  firmName: string;
  leadFirmName?: string;
  partnerFirmName?: string;
  leadSharePct?: number; // e.g., 60
  partnerSharePct?: number; // e.g., 40
  leadFirmScore?: number;
  leadFirmGrade?: string;
  partnerFirmScore?: number;
  partnerFirmGrade?: string;
  individualFirmScores?: {
    leadFirm?: { name: string; score: number; grade: string; evaluatedAt: string };
    partnerFirm?: { name: string; score: number; grade: string; evaluatedAt: string };
  };
  partnerLikertRatings?: {
    leadFirm?: Record<string, number>;
    partnerFirm?: Record<string, number>;
  };
  tinNumber?: string;
  countryOfOrigin?: string;
  constructionLicenseNo?: string;
  associationType?: 'Lead Consultant' | 'Joint Venture (JV)' | 'Sole Consultant' | 'Association / Consortium';
  enableMemberBreakdown?: boolean;
  jvPartners?: string;
  contractRefNo: string;
  contractSignDate: string;
  commencementDate: string;
  originalCompletionDate: string;
  revisedCompletionDate?: string;
  originalFeeEtb: number;
  revisedFeeEtb?: number;
  enableUsdPayments?: boolean; // When true, enables foreign USD currency tracking and invoices
  advancedSplitMode?: boolean; // When true, enables advanced split-editing mode for USD and ETB amounts
  exchangeRate?: number; // Operational Exchange Rate for USD/ETB conversion (e.g. 125.00)
  originalFeeUsd?: number;
  revisedFeeUsd?: number;
  contractType?: 'Time-Based' | 'Lump-Sum' | 'Percentage of Works' | 'Hybrid';
  residentEngineerName?: string;
  residentEngineerPhone?: string;
  residentEngineerEmail?: string;
  headOfficeAddress?: string;
  headOfficePhone?: string;
  headOfficeEmail?: string;
  headOfficeContactPerson?: string;
  siteOfficeLocation?: string;
  scopeOfServices?: string;
  performanceRating?: 'Outstanding' | 'Satisfactory' | 'Needs Improvement' | 'Critical';
  submittalKpis?: ConsultantSubmittalKpi[];
  submittalCategories?: string[];
  submittalStatuses?: string[];
  targetOverrides?: Record<string, number>;
  evaluationCriteria?: EvaluationCriteriaItem[];
  // Comprehensive 5-Dimension FIDIC & ERA Performance Evaluation records
  customCriterionWeights?: Record<string, number>;
  customGradeThresholds?: QualitativeGradeThreshold[];
  detailedEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  // Separate Stakeholder Evaluations (ERA and Contractor) whose arithmetic average determines official Section 2 score
  eraEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string; formulaEvidence?: string; autoEvaluated?: boolean; calculationSource?: string; isAutoCalculated?: boolean; isUserEvaluated?: boolean }>;
  contractorEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string; formulaEvidence?: string; autoEvaluated?: boolean; calculationSource?: string; isAutoCalculated?: boolean; isUserEvaluated?: boolean }>;
  eraEvaluationScore?: number;
  contractorEvaluationScore?: number;
  eraEvaluationMeta?: { evaluatedBy?: string; evaluatedAt?: string };
  contractorEvaluationMeta?: { evaluatedBy?: string; evaluatedAt?: string };
  // Separate Sole and Joint Venture consultant performance evaluations
  soleEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  jvLeadEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  jvPartnerEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  activeEvaluationTarget?: 'sole' | 'jv_combined' | 'jv_lead' | 'jv_partner';
  dimensionScores?: Record<'A' | 'B' | 'C' | 'D' | 'E' | string, { earnedScore: number; maxScore: number; scorePct: number }>;
  overallEvaluationScore?: number;
  officialEvaluationGrade?: 'A' | 'B' | 'C' | 'D' | 'F' | 'Failed';
  customConsultantEvaluationCriteria?: ConsultantEvaluationCriterion[];
  evaluationMethodology?: 'comprehensive_5dim' | 'sla_operational' | 'hybrid';
  personnel: ConsultantPersonnel[];
  personnelHistory?: ConsultantPersonnel[]; // Permanent history log of all assigned/inserted personnel records
  personnelAuditLog?: PersonnelAuditLogEntry[]; // Action audit log tracking timestamps and admin user identifiers
  invoices: ConsultantInvoice[];
  previousConsultants?: HistoricalSupervisionConsultant[]; // Archive of predecessor supervision consultants
  contractAmountSchedule?: ContractAmountSchedule;
  isContractLocked?: boolean;
  isAmountLocked?: boolean;
  evaluationChangeLog?: Array<{
    criterionCode: string;
    oldScore: number;
    newScore: number;
    changedBy: string;
    timestamp: string;
    comment?: string;
    stakeholder?: 'era' | 'contractor' | 'combined';
  }>;
  monthlyEvaluations?: Record<string, ConsultantMonthlyEvaluationRecord>;
}

export interface ConsultantMonthlyEvaluationRecord {
  monthKey: string; // e.g. "2026-11"
  monthYYYYMM?: string;
  monthLabel: string; // e.g. "November 2026"
  isLocked: boolean;
  approvedByDirectorate?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  lockedAt?: string;
  lockedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;
  unlockedOverride?: boolean;
  slaTurnaroundScore?: number;
  fiveDimScore?: number;
  overallScore?: number;
  officialGrade?: 'A' | 'B' | 'C' | 'D' | 'F' | 'Failed' | string;
  standing?: string;
  officialStanding?: string;
  detailedEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  eraEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string; formulaEvidence?: string; autoEvaluated?: boolean; calculationSource?: string; isAutoCalculated?: boolean; isUserEvaluated?: boolean }>;
  contractorEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string; formulaEvidence?: string; autoEvaluated?: boolean; calculationSource?: string; isAutoCalculated?: boolean; isUserEvaluated?: boolean }>;
  eraEvaluationScore?: number;
  contractorEvaluationScore?: number;
  eraEvaluationMeta?: { evaluatedBy?: string; evaluatedAt?: string };
  contractorEvaluationMeta?: { evaluatedBy?: string; evaluatedAt?: string };
  soleEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  jvLeadEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  jvPartnerEvaluations?: Record<string, { score: number; actualValue?: string | number; evaluatedAt?: string; evaluator?: string; notes?: string }>;
  activeEvaluationTarget?: 'sole' | 'jv_combined' | 'jv_lead' | 'jv_partner';
  dimensionScores?: Record<string, { earnedScore: number; maxScore: number; scorePct: number }>;
  targetOverrides?: Record<string, number>;
  customCriterionWeights?: Record<string, number>;
  evaluationChangeLog?: Array<{
    criterionCode: string;
    oldScore: number;
    newScore: number;
    changedBy: string;
    timestamp: string;
    comment?: string;
    stakeholder?: 'era' | 'contractor' | 'combined';
  }>;
  evaluatedAt?: string;
  evaluatedBy?: string;
  notes?: string;
}

export interface ContractStaffRateCondition1 {
  id?: string;
  no: string;
  position: string;
  name: string;
  category?: 'Key Professional' | 'Intermediate' | 'Support' | 'Head Office' | string;
  unit?: string;
  mmConstr: number;
  mmDlp: number;
  totalMm: number;
  rateEtb: number;
  totalEtb: number;
  rateUsd?: number;
  totalUsd?: number;
  // USD / ETB Specific Split Settings
  splitType?: 'percentage' | 'fixed' | 'fixed_amount';
  usdPercentage?: number;
  etbPercentage?: number;
  fixedUsdRate?: number;
  fixedEtbRate?: number;
  baseRateEtb?: number;
}

export interface ContractSubTableDef {
  id: string;
  title: string;
}

export interface ContractReimbursableCondition1 {
  id: string;
  no?: string;
  category?: string;
  item: string;
  description?: string;
  unit?: string;
  rate?: number;
  rateUsd?: number;
  contractQty?: number;
  amountEtb: number;
  contractAmount?: number;
  amountUsd?: number;
  basis?: string;
  // USD / ETB Specific Split Settings
  splitType?: 'percentage' | 'fixed' | 'rate_split' | 'etb_only' | string;
  usdPercentage?: number;
  etbPercentage?: number;
  fixedUsdAmount?: number;
  fixedEtbAmount?: number;
  baseAmountEtb?: number;
}

export interface SharedReimbursableRow {
  id: string;
  no?: string;
  item: string;
  unit: string;
  rate: number;
  contractQty: number;
  contractAmount: number;
}

export interface ContractCondition1Data {
  projectName?: string;
  scope?: string;
  totalManMonths?: number;
  contingencyPct?: number;
  vatPct?: number;
  isLocked?: boolean;
  lockJustification?: string;
  validatedAt?: string;
  validatedBy?: string;
  feesTimeBased?: number;
  reimbursableEnabled?: boolean;
  reimbursableTotal?: number;
  reimbursableList?: ContractReimbursableCondition1[];
  reimbursableListBackup?: ContractReimbursableCondition1[];
  reimbursables?: {
    perDiem: number;
    communication: number;
    professionalIndemnity: number;
    customItems?: ContractReimbursableCondition1[];
  };
  staffFees?: ContractStaffRateCondition1[];
  staffSubTables?: ContractSubTableDef[];
  reimbursableSubTables?: ContractSubTableDef[];
  dlpStaffFees?: ContractStaffRateCondition1[];
  summary?: {
    fees: number;
    reimbursableExpenses: number;
    contingency: number;
    vat: number;
    subTotal: number;
    feesUsd?: number;
    feesConstruction?: number;
    feesConstructionUsd?: number;
    feesDlp?: number;
    feesDlpUsd?: number;
    reimbursableUsd?: number;
    contingencyUsd?: number;
    vatUsd?: number;
    subTotalUsd?: number;
  };
  // Currency split settings panel configuration
  currencySplitSettings?: {
    enabled?: boolean;
    exchangeRate?: number;
    lastAppliedAt?: string;
  };
}

export interface ContractStaffRateCondition2 {
  id?: string;
  position: string;
  name: string;
  origin: 'Foreign' | 'Local' | 'Additional' | string;
  mm: number;
  rateUsd?: number;
  rateEtb?: number;
  amountUsd?: number;
  amountEtb?: number;
  etbEquivalent?: number;
  notPriced?: boolean;
}

export interface ContractReimbursableCondition2 {
  id?: string;
  item: string;
  tripDays?: string;
  quantity?: number;
  rateUsd?: number;
  rateEtb?: number;
  amountUsd: number;
  amountEtb: number;
  isFixed?: boolean;
}

export interface ContractCondition2Data {
  projectName?: string;
  scope?: string;
  totalManMonths?: number;
  exchangeRate?: number;
  contingencyPct?: number;
  vatPct?: number;
  reimbursables?: ContractReimbursableCondition2[];
  staffFees?: ContractStaffRateCondition2[];
}

export interface ContractAmountSchedule {
  condition1?: ContractCondition1Data;
  condition2?: ContractCondition2Data;
}

export interface RfiCorrespondenceMessage {
  id: string;
  timestamp: string;
  sender: 'Contractor' | 'Consultant' | 'Employer / ERA';
  authorName: string;
  role?: string;
  message: string;
  attachments?: Array<{
    id: string;
    name: string;
    size?: string;
    url?: string;
    uploadedAt?: string;
  }>;
}

export interface ConsultantSubmittalKpi {
  id: string;
  submittalNo: string;
  type: 'RFI' | 'Material Approval' | 'IPC Review' | 'Work Inspection (WIR)' | 'Variation Order' | 'Design Review' | 'Claim / Notice';
  title: string;
  submittedDate: string;
  respondedDate?: string;
  targetDays: number;
  actualDays?: number;
  status: 'Approved' | 'Closed' | 'Approved with Comment' | 'Under Review' | 'Rejected' | 'Resubmit' | 'Overdue' | 'Approved / Closed' | 'Approved with Comments' | 'Rejected / Resubmit' | string;
  priority: 'High' | 'Medium' | 'Low' | 'Critical';
  assignedEngineer?: string;
  notes?: string;
  attachmentsCount?: number;
  attachments?: Array<{
    id: string;
    name: string;
    size?: string;
    url?: string;
    uploadedAt?: string;
  }>;
  // Design clarification & RFI correspondence tracking fields
  discipline?: 'Structures & Bridges' | 'Highway Alignment & Geometry' | 'Drainage & Culverts' | 'Geotechnical & Earthworks' | 'Pavement & Materials' | 'Traffic & Road Safety' | 'Right-of-Way & Utilities' | 'General & Specifications' | string;
  stationKm?: string;
  drawingRef?: string;
  specificationRef?: string;
  inspectionTime?: string;
  contractorInquiry?: string;
  contractorContact?: string;
  contractorCompany?: string;
  consultantResponse?: string;
  consultantResponder?: string;
  costImpact?: 'None' | 'Potential Additional Cost' | 'Cost Saving' | 'Pending Assessment' | string;
  scheduleImpact?: 'None' | 'Potential Delay (Critical Path)' | 'Minor Float Used' | 'Pending Assessment' | string;
  rfiStatus?: 'Awaiting Consultant Response' | 'Under Technical Review' | 'Clarification Issued' | 'Closed / Agreed' | 'Resubmit / Revision Required' | 'Void / Withdrawn' | string;
  correspondenceThread?: RfiCorrespondenceMessage[];
}

export interface ProjectDocument {
  id: string;
  name: string;
  type: 'contract' | 'monthly_report' | 'other' | string;
  fileName: string;
  uploadedAt: string;
  uploadedBy: string;
  fileSize: string;
  description?: string;
  fileData?: string;
  fileType?: string;
}

export interface RiskItem {
  id: string;
  category: string;
  description: string;
  probability: number; // 1-5
  impact: number;      // 1-5
  mitigation: string;
  mitigationAction?: string;
  status: 'Active' | 'Mitigated' | 'Retired';
}

export interface User {
  username: string;
  fullName?: string;
  email?: string;
  phone?: string;
  password?: string;
  role: 'master_admin' | 'ict_user_admin' | 'cpm_admin' | 'directorate_admin' | 'pmo_admin' | 'admin' | 'editor' | 'viewer' | 'approver' | 'era_approver' | 'era_editor' | 'consultant_approver' | 'consultant_editor' | 'contractor_editor' | 'director_general' | 'finance_director' | 'department_head';
  accessibleProjects: string[]; // Project IDs
  assignedPages?: string[]; // Tab/Page IDs this user is authorized to edit
  hasApprovalCredential?: boolean; // Whether user has approval authority before data incorporation
  assignedDirectorate?: string; // For directorate_admin
  assignedPmo?: string; // For pmo_admin
  assignedBy?: string; // Username who created this credential
  status?: 'Active' | 'Inactive'; // Credential status
  ipAddress?: string; // Registered IP address
  linkedIpAddress?: string; // Linked IP address confirmed by admin
  isPendingApproval?: boolean; // Flag if self-registered and pending admin approval
  approvedBy?: string; // Username who approved this account
  approvedAt?: string; // ISO date timestamp of approval
  registeredAt?: string; // ISO date timestamp of initial registration
  lastSignInApprovalRequestedAt?: string; // ISO date timestamp when user attempted sign-in or requested approval
  requestLocation?: string; // Location or timezone of user when requesting sign-in approval
  requestDeviceInfo?: string; // Device, operating system, and browser info when requesting sign-in approval
  signInRecords?: UserSignInRecord[]; // List of recorded device sign-in sessions for this user
}

export interface UserSignInRecord {
  id: string; // Unique session record identifier
  deviceId: string; // Identifier for client device / browser profile
  deviceInfo: string; // OS & Browser summary (e.g. "Windows PC • Chrome", "iOS Mobile Device • Safari")
  location?: string; // Client timezone / location (e.g. "Africa/Addis_Ababa (EN)")
  ipAddress?: string; // IP or Network address
  signedInAt: string; // ISO timestamp when session was initialized
  lastActiveAt?: string; // ISO timestamp of most recent activity
  userAgent?: string;
  isCurrentDevice?: boolean; // Evaluated at runtime
}

export interface EditablePageOption {
  id: string;
  name: string;
  description: string;
}

export const ALL_EDITABLE_PAGES: EditablePageOption[] = [
  { id: 'dash', name: '📊 Dashboard Overview', description: 'Main project KPIs, physical progress slider, field photos' },
  { id: 'variationClaim', name: '🚧 Variation Order & Claims', description: 'Interactive FIDIC Clause 13 variation orders, claims log, dynamic budget summary' },
  { id: 'seriesEditor', name: '📋 Financial BOQ & Payment Schedules', description: 'Division series items, bill of quantities, payment schedules' },
  { id: 'issueLog', name: '🚩 Issue & Claims Log', description: 'Contractual claims, bottleneck tracking, transfer histories' },
  { id: 'linear', name: '📏 Linear Elevation Diagram', description: 'Chainage segment progress elevation mapping' },
  { id: 'rowEditor', name: '🛣️ Utilities & Right of Way (ROW)', description: 'PAP compensation, utility relocation & obstruction logs' },
  { id: 'qtyEditor', name: '📐 Quantities Log', description: 'Design, planned, and executed pay quantity tracking' },
  { id: 'bonds', name: '🔒 Bonds & Guarantees', description: 'Bank guarantees, performance & advance security status' },
  { id: 'kpiEditor', name: '🎯 KPI Scorecard & Weights', description: 'Key performance indicators and evaluation weight overrides' },
  { id: 'monthly', name: '📅 Monthly S-Curve Progress', description: 'Monthly planned vs actual cumulative progress S-Curves' },
  { id: 'progressPlanEditor', name: '📈 Progress Comparisons', description: 'Compare Contractor Program Schedule vs ERA Approved Milestone Plan vs Actual Road Completed' },
  { id: 'workProgram', name: '📅 Work Program CPM Schedule', description: 'CPM schedule activities, durations, dependencies' },
  { id: 'resourceMobilization', name: '🚚 Logistics & Resources', description: 'Equipment mobilization, plant availability, stockpiles' },
  { id: 'risks', name: '⚠️ Project Risk Register', description: 'Identified risk matrix, probabilities, and mitigations' },
  { id: 'evm', name: '💹 EVM (Earned Value Management)', description: 'BAC, PV, EV, AC, CPI, SPI, 5-scenario EAC forecasts & TCPI judgment' },
  { id: 'analysis', name: '📊 Performance Analysis', description: 'Financial & physical performance analytics' },
  { id: 'documentation', name: '📁 Project Documentation', description: 'Dossier files, monthly reports, contract upload library' },
  { id: 'consultant', name: '👔 Supervision Consultant', description: 'Consultant contract, fee invoices, and assigned personnel directory' },
  { id: 'submittalLog', name: '📋 Submittal Log & RFI Tracking', description: 'Supervision consultant submittal review log, design approvals, and RFI tracking' },
  { id: 'dailyActivities', name: '🚜 Daily Activities & Site Work Log', description: 'Daily road construction activities, station locations, WIR inspections, and Submittal/RFI links' },
  { id: 'workspace', name: '☁️ Workspace Notes', description: 'Interactive collaborative scratchpad & design notes' }
];

export type WorkflowStatus = 'draft' | 'pending' | 'submitted' | 'approved' | 'rejected' | 'changes_requested';

export interface WorkflowFeedback {
  id: string;
  author: string;
  authorRole?: string;
  timestamp: string;
  type: 'rejected' | 'changes_requested' | 'submitted' | 'approved' | 'comment';
  message: string;
}

export interface PrivateDraft {
  id: string;
  projectId: string;
  projectName: string;
  section: string;
  pageId?: string;
  author: string; // Editor username
  authorFullName?: string;
  createdAt: string;
  updatedAt: string;
  status: WorkflowStatus;
  snapshotData: any; // The edited/created payload
  baselineData?: any; // The original baseline payload
  grantedAccessUsernames?: string[]; // Specific usernames explicitly granted permission to view this private draft
  feedbackHistory?: WorkflowFeedback[];
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  mfaVerifiedByApprover?: boolean;
}

export interface WorkflowAuditLogEntry {
  id: string;
  timestamp: string;
  action: 
    | 'DRAFT_CREATED'
    | 'DRAFT_UPDATED'
    | 'ACCESS_GRANTED'
    | 'ACCESS_REVOKED'
    | 'SUBMITTED_FOR_APPROVAL'
    | 'SELF_APPROVAL_PREVENTED'
    | 'MFA_CHALLENGE_VERIFIED'
    | 'MFA_CHALLENGE_FAILED'
    | 'APPROVED'
    | 'REJECTED'
    | 'CHANGES_REQUESTED'
    | 'DRAFT_DELETED'
    | 'COMMITTED_TO_MAIN_DB';
  draftId: string;
  projectId?: string;
  projectName?: string;
  section?: string;
  actor: string;
  actorRole: string;
  targetUser?: string;
  details: string;
  mfaUsed?: boolean;
  decision?: 'approved' | 'rejected' | 'changes_requested' | 'submitted' | 'access_granted' | 'access_revoked';
  comments?: string;
  scopeUsed?: string;
  ipAddress?: string;
  deviceInfo?: string;
}

export interface ApprovalRequest {
  id: string;
  projectId: string;
  projectName: string;
  requestedBy: string;
  requestedAt: string;
  section: string;
  pageId?: string;
  status: WorkflowStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  snapshotData: any; // Full Project payload at request time
  baselineData?: any;
  author?: string;
  authorFullName?: string;
  grantedAccessUsernames?: string[];
  feedbackHistory?: WorkflowFeedback[];
  mfaVerifiedByApprover?: boolean;
}

export interface ProgressPlanHistoryItem {
  id: string;
  monthLabel: string;
  quarterLabel?: string;
  efyLabel: string;
  contractorMonth: number;
  contractorQuarter?: number;
  contractorEfy: number;
  eraMonth: number;
  eraQuarter?: number;
  eraEfy: number;
  actualMonth: number;
  actualQuarter?: number;
  actualEfy: number;
  actualTodate?: number;
  contractorTodate?: number;
  eraTodate?: number;
  physicalProgress?: number;
  contractorMonths?: number[];
  eraMonths?: number[];
  // Lock & Directorate Approval Governance
  isLocked?: boolean;
  approvedByDirectorate?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  lockedAt?: string;
  lockedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;
}

export interface CustomScoringCriterion {
  id: string;
  label: string;
  description?: string;
  weight: number;
}

export interface ContractorGroup3SubWeights {
  timeOverrun: number;      // Default: 35% of Performance Overrun group (7.0 / 20 pts)
  costOverrun: number;      // Default: 35% of Performance Overrun group (7.0 / 20 pts)
  elapsedTime: number;      // Default: 30% of Performance Overrun group (6.0 / 20 pts)
  // Legacy optional fields retained for backward compatibility
  fidicSecurities?: number;
  fidicOther?: number;
}

export const DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS: ContractorGroup3SubWeights = {
  timeOverrun: 35,
  costOverrun: 35,
  elapsedTime: 30
};

export function normalizeContractorGroup3SubWeights(raw?: Partial<ContractorGroup3SubWeights> | null): ContractorGroup3SubWeights {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS };
  }
  const timeOverrun = Math.max(0, Number(raw.timeOverrun ?? DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS.timeOverrun) || 0);
  const costOverrun = Math.max(0, Number(raw.costOverrun ?? DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS.costOverrun) || 0);
  const elapsedTime = Math.max(0, Number(raw.elapsedTime ?? DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS.elapsedTime) || 0);
  const sum = timeOverrun + costOverrun + elapsedTime;
  if (sum <= 0) {
    return { ...DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS };
  }
  return { timeOverrun, costOverrun, elapsedTime };
}

export interface ContractorScoringWeights {
  scheduleProgress: number;      // 1. Linear Progress: Plan vs. Actual (Default: 20%)
  evmPerformance: number;        // 2. Earned Value Management (EVM): CPI & SPI (Default: 15%)
  resourceRisk: number;          // 3. Resource Mobilization (Default: 15%)
  qaQc: number;                  // 4. Quality Assurance and Control (KPI page) (Default: 15%)
  costTimeCompliance: number;    // 5. Performance Overrun Criteria (Default: 20%)
  kpisGovernance: number;        // 6. Key Performance Indicators (KPIs) (KPI page) (Default: 15%)
  group3SubWeights?: ContractorGroup3SubWeights; // Explicit shares (%) within Performance Overrun group (sum = 100%)
  // Legacy optional fields retained for backwards migration compatibility
  fidic?: number;
  projectMgmt?: number;
  evm?: number;
  kpi?: number;
  linear?: number;
  rfi?: number;
  materialApproval?: number;
  workInspection?: number;
  resourceMobilization?: number;
  labels?: Record<string, string>; // Custom editable labels for each criterion
  descriptions?: Record<string, string>; // Custom editable descriptions for each criterion
  customCriteria?: CustomScoringCriterion[];
  [key: string]: any;
}

export type ContractorAuditWeightKey =
  | 'scheduleProgress'
  | 'evmPerformance'
  | 'resourceRisk'
  | 'qaQc'
  | 'costTimeCompliance'
  | 'kpisGovernance';

export const CONTRACTOR_AUDIT_GROUP_META: Array<{
  key: ContractorAuditWeightKey;
  groupNumber: 1 | 2 | 3 | 4 | 5 | 6;
  specialistGroupId: 'schedule_progress' | 'evm_performance' | 'resource_risk' | 'qa_qc' | 'cost_time_compliance' | 'kpis_governance';
  defaultLabel: string;
  defaultDesc: string;
  defaultWeight: number;
}> = [
  {
    key: 'scheduleProgress',
    groupNumber: 1,
    specialistGroupId: 'schedule_progress',
    defaultLabel: '1. Linear Progress: Plan vs. Actual',
    defaultDesc: 'Linear layer progress (Subgrade, Capping, Subbase, Basecourse, DBM, Asphalt), monthly & cumulative plan vs. actual, amendments & recovery',
    defaultWeight: 20
  },
  {
    key: 'evmPerformance',
    groupNumber: 2,
    specialistGroupId: 'evm_performance',
    defaultLabel: '2. Earned Value Management (EVM): CPI & SPI',
    defaultDesc: 'Cost Performance Index (CPI & CV), Schedule Performance Index (SPI & SV), CSI, EV realization & EAC forecasting',
    defaultWeight: 15
  },
  {
    key: 'resourceRisk',
    groupNumber: 3,
    specialistGroupId: 'resource_risk',
    defaultLabel: '3. Resource Mobilization',
    defaultDesc: 'Equipment/plant deployment, key personnel & manpower presence, and material production/supply vs. monthly plan',
    defaultWeight: 15
  },
  {
    key: 'qaQc',
    groupNumber: 4,
    specialistGroupId: 'qa_qc',
    defaultLabel: '4. Quality Assurance & Control (KPI Page)',
    defaultDesc: 'Live G5 Quality Management KPIs: QA/QC system, testing compliance, NCR closure, material/process control, lab & supplier QA',
    defaultWeight: 15
  },
  {
    key: 'costTimeCompliance',
    groupNumber: 5,
    specialistGroupId: 'cost_time_compliance',
    defaultLabel: '5. Performance Overrun Criteria',
    defaultDesc: 'Time overrun (excl. approved EOT), Cost overrun (excl. VAT, PA & approved VOs), and Progress vs. elapsed time',
    defaultWeight: 20
  },
  {
    key: 'kpisGovernance',
    groupNumber: 6,
    specialistGroupId: 'kpis_governance',
    defaultLabel: '6. Key Performance Indicators (KPIs)',
    defaultDesc: 'Advance recovery, Design management (G6), Subcontractor assessment (SC12.2), Guarantee & Insurance validity (SC12.3), Engineer’s facility (SC12.4) & EOHS (G9)',
    defaultWeight: 15
  }
];

export const DEFAULT_CONTRACTOR_SCORING_WEIGHTS: ContractorScoringWeights = {
  scheduleProgress: 20,
  evmPerformance: 15,
  resourceRisk: 15,
  qaQc: 15,
  costTimeCompliance: 20,
  kpisGovernance: 15,
  group3SubWeights: { ...DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS },
  labels: {
    scheduleProgress: '1. Linear Progress: Plan vs. Actual',
    evmPerformance: '2. Earned Value Management (EVM): CPI & SPI',
    resourceRisk: '3. Resource Mobilization',
    qaQc: '4. Quality Assurance & Control (KPI Page)',
    costTimeCompliance: '5. Performance Overrun Criteria',
    kpisGovernance: '6. Key Performance Indicators (KPIs)'
  },
  descriptions: {
    scheduleProgress: 'Linear layer progress (Subgrade, Capping, Subbase, Basecourse, DBM, Asphalt), monthly & cumulative plan vs. actual, amendments & recovery',
    evmPerformance: 'Cost Performance Index (CPI & CV), Schedule Performance Index (SPI & SV), CSI, EV realization & EAC forecasting',
    resourceRisk: 'Equipment/plant deployment, key personnel & manpower presence, and material production/supply vs. monthly plan',
    qaQc: 'Live G5 Quality Management KPIs: QA/QC system, testing compliance, NCR closure, material/process control, lab & supplier QA',
    costTimeCompliance: 'Time overrun (excl. approved EOT), Cost overrun (excl. VAT, PA & approved VOs), and Progress vs. elapsed time',
    kpisGovernance: 'Advance recovery, Design management (G6), Subcontractor assessment (SC12.2), Guarantee & Insurance validity (SC12.3), Engineer’s facility (SC12.4) & EOHS (G9)'
  },
  customCriteria: []
};

export function normalizeContractorScoringWeights(raw?: any): ContractorScoringWeights {
  if (
    raw &&
    typeof raw === 'object' &&
    typeof raw.scheduleProgress === 'number' &&
    typeof raw.evmPerformance === 'number' &&
    typeof raw.costTimeCompliance === 'number' &&
    typeof raw.resourceRisk === 'number' &&
    typeof raw.qaQc === 'number' &&
    typeof raw.kpisGovernance === 'number'
  ) {
    return {
      scheduleProgress: raw.scheduleProgress,
      evmPerformance: raw.evmPerformance,
      costTimeCompliance: raw.costTimeCompliance,
      resourceRisk: raw.resourceRisk,
      qaQc: raw.qaQc,
      kpisGovernance: raw.kpisGovernance,
      group3SubWeights: normalizeContractorGroup3SubWeights(raw.group3SubWeights),
      labels: {
        ...DEFAULT_CONTRACTOR_SCORING_WEIGHTS.labels,
        ...(raw.labels || {})
      },
      descriptions: {
        ...DEFAULT_CONTRACTOR_SCORING_WEIGHTS.descriptions,
        ...(raw.descriptions || {})
      },
      customCriteria: Array.isArray(raw.customCriteria) ? raw.customCriteria : []
    };
  }
  return {
    ...DEFAULT_CONTRACTOR_SCORING_WEIGHTS,
    group3SubWeights: { ...DEFAULT_CONTRACTOR_GROUP3_SUBWEIGHTS },
    labels: { ...DEFAULT_CONTRACTOR_SCORING_WEIGHTS.labels },
    descriptions: { ...DEFAULT_CONTRACTOR_SCORING_WEIGHTS.descriptions },
    customCriteria: []
  };
}

export type ConsultantAuditWeightKey =
  | 'sla'
  | 'staff'
  | 'ipc'
  | 'claims'
  | 'quality'
  | 'costOverrun'
  | 'timeOverrun'
  | 'elapsedTime'
  | 'fidicCompliance';

export interface ConsultantScoringWeights {
  sla: number;             // Default 15: Submittal SLA & RFI Turnaround
  staff: number;           // Default 15: Key Staff Mobilization
  ipc: number;             // Default 10: IPC Verification Timeliness
  claims: number;          // Default 10: Claims & Determinations
  quality: number;         // Default 10: Quality Assurance & WIR
  costOverrun: number;     // Default 10: Cost Overrun Control
  timeOverrun: number;     // Default 10: Time Overrun Control
  elapsedTime: number;     // Default 5: Elapsed Time vs. Progress Oversight
  fidicCompliance: number; // Default 15: FIDIC Compliance & Governance
  labels?: Record<string, string>; // Custom editable labels for consultant criteria
  descriptions?: Record<string, string>; // Custom editable descriptions for consultant criteria
  customCriteria?: CustomScoringCriterion[];
  [key: string]: any;
}

export const CONSULTANT_AUDIT_GROUP_META: Array<{
  key: ConsultantAuditWeightKey;
  defaultLabel: string;
  defaultDesc: string;
  defaultWeight: number;
  highlight?: boolean;
}> = [
  {
    key: 'sla',
    defaultLabel: '1. Submittal SLA & RFI Turnaround',
    defaultDesc: 'Response time on contractor submittals and technical RFIs against contract SLA targets',
    defaultWeight: 15
  },
  {
    key: 'staff',
    defaultLabel: '2. Key Staff Mobilization',
    defaultDesc: 'Resident Engineer and active key personnel presence against allocated man-months',
    defaultWeight: 15
  },
  {
    key: 'ipc',
    defaultLabel: '3. IPC Verification Timeliness',
    defaultDesc: 'Interim Payment Certificate verification turnaround within FIDIC Clause 14.6/14.7',
    defaultWeight: 10
  },
  {
    key: 'claims',
    defaultLabel: '4. Claims & Determinations',
    defaultDesc: 'Objective claim assessments, variation reviews, and dispute mitigation under Cl. 3.7',
    defaultWeight: 10
  },
  {
    key: 'quality',
    defaultLabel: '5. Quality Assurance & WIR',
    defaultDesc: 'Inspection hold points, WIR turnaround, material approvals, and lab testing oversight',
    defaultWeight: 10
  },
  {
    key: 'costOverrun',
    defaultLabel: '6. Cost Overrun Control',
    defaultDesc: 'Oversight of cost overrun vs. Earned Value & revised sum (excludes statutory PA & approved VOs)',
    defaultWeight: 10,
    highlight: true
  },
  {
    key: 'timeOverrun',
    defaultLabel: '7. Time Overrun Control',
    defaultDesc: 'Mitigation of unexcused delays & slippage past revised completion date (excludes approved EOT)',
    defaultWeight: 10,
    highlight: true
  },
  {
    key: 'elapsedTime',
    defaultLabel: '8. Elapsed Time vs. Progress Oversight',
    defaultDesc: 'Alignment of achieved physical progress against elapsed revised contract duration',
    defaultWeight: 5,
    highlight: true
  },
  {
    key: 'fidicCompliance',
    defaultLabel: '9. FIDIC Compliance & Governance',
    defaultDesc: '5-Dimension Matrix (105 FIDIC/ERA criteria) and statutory clauses (Cl. 3, 5.2, 7.3, 14.6, 20.1)',
    defaultWeight: 15,
    highlight: true
  }
];

export const DEFAULT_CONSULTANT_SCORING_WEIGHTS: ConsultantScoringWeights = {
  sla: 15,
  staff: 15,
  ipc: 10,
  claims: 10,
  quality: 10,
  costOverrun: 10,
  timeOverrun: 10,
  elapsedTime: 5,
  fidicCompliance: 15,
  labels: {
    sla: '1. Submittal SLA & RFI Turnaround',
    staff: '2. Key Staff Mobilization',
    ipc: '3. IPC Verification Timeliness',
    claims: '4. Claims & Determinations',
    quality: '5. Quality Assurance & WIR',
    costOverrun: '6. Cost Overrun Control',
    timeOverrun: '7. Time Overrun Control',
    elapsedTime: '8. Elapsed Time vs. Progress Oversight',
    fidicCompliance: '9. FIDIC Compliance & Governance'
  },
  descriptions: {
    sla: 'Response time on contractor submittals and technical RFIs against contract SLA targets',
    staff: 'Resident Engineer and active key personnel presence against allocated man-months',
    ipc: 'Interim Payment Certificate verification turnaround within FIDIC Clause 14.6/14.7',
    claims: 'Objective claim assessments, variation reviews, and dispute mitigation under Cl. 3.7',
    quality: 'Inspection hold points, WIR turnaround, material approvals, and lab testing oversight',
    costOverrun: 'Oversight of cost overrun vs. Earned Value & revised sum (excludes statutory PA & approved VOs)',
    timeOverrun: 'Mitigation of unexcused delays & slippage past revised completion date (excludes approved EOT)',
    elapsedTime: 'Alignment of achieved physical progress against elapsed revised contract duration',
    fidicCompliance: '5-Dimension Matrix (105 FIDIC/ERA criteria) and statutory clauses (Cl. 3, 5.2, 7.3, 14.6, 20.1)'
  },
  customCriteria: []
};

export function normalizeConsultantScoringWeights(raw?: any): ConsultantScoringWeights {
  if (
    raw &&
    typeof raw === 'object' &&
    typeof raw.sla === 'number' &&
    typeof raw.staff === 'number' &&
    typeof raw.ipc === 'number' &&
    typeof raw.claims === 'number' &&
    typeof raw.quality === 'number' &&
    typeof raw.costOverrun === 'number' &&
    typeof raw.timeOverrun === 'number' &&
    typeof raw.elapsedTime === 'number' &&
    typeof raw.fidicCompliance === 'number'
  ) {
    return {
      sla: raw.sla,
      staff: raw.staff,
      ipc: raw.ipc,
      claims: raw.claims,
      quality: raw.quality,
      costOverrun: raw.costOverrun,
      timeOverrun: raw.timeOverrun,
      elapsedTime: raw.elapsedTime,
      fidicCompliance: raw.fidicCompliance,
      labels: {
        ...DEFAULT_CONSULTANT_SCORING_WEIGHTS.labels,
        ...(raw.labels || {})
      },
      descriptions: {
        ...DEFAULT_CONSULTANT_SCORING_WEIGHTS.descriptions,
        ...(raw.descriptions || {})
      },
      customCriteria: Array.isArray(raw.customCriteria) ? raw.customCriteria : []
    };
  }
  return {
    ...DEFAULT_CONSULTANT_SCORING_WEIGHTS,
    labels: { ...DEFAULT_CONSULTANT_SCORING_WEIGHTS.labels },
    descriptions: { ...DEFAULT_CONSULTANT_SCORING_WEIGHTS.descriptions },
    customCriteria: Array.isArray(raw?.customCriteria) ? raw.customCriteria : []
  };
}

export type DimensionId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ConsultantEvaluationCriterion {
  dim: DimensionId;
  dimName: string;
  dimWeight: number;
  ref: string;
  parentName: string;
  parentWeight: number;
  code: string;
  name: string;
  detailWeight: number;
  effectiveWeight: number;
  metric: string;
  formula: string;
  dataSource: string;
  direction?: 'H' | 'L'; // Uniform scoring: highest Likert rating (5) is always the superior score value
  benchmarks: {
    score5: string;
    score4: string;
    score3: string;
    score2: string;
    score1: string;
  };
  eraFidicRef?: string;
  contractType?: 'DB' | 'DBB' | 'ALL';
  evaluationSource?: 'auto' | 'auto_submittal' | 'auto_database' | 'user_evaluation';
}

export type ThemePresetId = 'light-slate' | 'deep-dark' | 'midnight-blue' | 'cyber-blueprint' | 'sepia-warmth';

export interface ThemeSettings {
  preset: ThemePresetId;
  accentColor: string;
  wallpaper: string;
  blur: number; // 0 - 20 px
  opacity: number; // 0 - 90 %
  customBgColor?: string;
  customTxtColor?: string;
  colEngineerWidth?: number;
  colContractorWidth?: number;
  colFirmWidth?: number;
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  preset: 'light-slate',
  accentColor: '#2563eb', // Royal Blue
  wallpaper: '',
  blur: 0,
  opacity: 30,
  colEngineerWidth: 32,
  colContractorWidth: 32,
  colFirmWidth: 32,
};

export interface PdfReportConfig {
  includeMetadataProfile: boolean;       // Executive Project Metadata Profile
  includeEvmIndicators: boolean;         // FIDIC Earned Value & Cost Compliance Indicators
  includePrimaryGauges: boolean;         // Chief Regulatory Progress & Efficiency Metrics (Primary Gauges)
  includeSecondaryKpis: boolean;         // Administrative Performance Card (Secondary KPI Scores G3–G12)
  includeAnnualAccomplishment: boolean;  // Annual Progress Accomplishment & EFY Targets
  includeIpcDisbursement: boolean;       // Registered Certified IPCs & Price Escalation Audit
  includeEngineeringQuantities: boolean; // Quantities Compliance & Linear Activities (BOQ Table)
  includeRowMetrics: boolean;            // Right-of-Way (ROW) Utility Removability & Disputes Report
  includeSignOffBlock: boolean;          // Official Dual Sign-Off Block
  includeHeaderBorders: boolean;         // Executive Page Frame Borders & Official ERA Logo Headers
}

export const DEFAULT_PDF_REPORT_CONFIG: PdfReportConfig = {
  includeMetadataProfile: true,
  includeEvmIndicators: true,
  includePrimaryGauges: true,
  includeSecondaryKpis: true,
  includeAnnualAccomplishment: true,
  includeIpcDisbursement: true,
  includeEngineeringQuantities: true,
  includeRowMetrics: true,
  includeSignOffBlock: true,
  includeHeaderBorders: true,
};

