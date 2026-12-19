import { Project, HistoryItem, HistoryChangeDetail, formatAccounting } from '../types';

/**
 * Maps field keys to human-readable display labels for the audit changelog.
 */
export const FIELD_LABELS: Record<string, string> = {
  name: 'Project Name',
  status: 'Project Lifecycle Status',
  contractor: 'Contractor',
  consultant: 'Consultant Firm',
  client: 'Employer / Client',
  contractType: 'Contract Type (DB/DBB)',
  classification: 'Road Classification',
  contractorGrade: 'Contractor Grade',
  programDirectorate: 'Program Directorate',
  pmo: 'Project Management Office (PMO)',
  lengthKm: 'Contract Total Length (Km)',
  spurRoadLengthKm: 'Spur Road Length (Km)',
  hasCappingLayer: 'Capping Layer Enabled',
  hasDbmLayer: 'DBM (Dense Bituminous Macadam) Layer Enabled',
  origAmount: 'Original Contract Amount (M ETB)',
  contractAmountEtb: 'Contract Amount (ETB)',
  revisedContractAmountEtb: 'Revised Contract Amount (ETB)',
  variation: 'Variation Orders Total (ETB)',
  provisionalSum: 'Provisional Sum (ETB)',
  signDate: 'Contract Signing Date',
  startDate: 'Commencement / Start Date',
  origDays: 'Original Contract Duration (Days)',
  eotDays: 'Extension of Time (EOT Days)',
  interimEotDays: 'Interim EOT (Days)',
  physicalProgress: 'Overall Physical Progress (%)',
  financialProgress: 'Financial Progress (%)',
  usdExchangeRate: 'USD Exchange Rate (ETB/USD)',
  annualInterestRate: 'Annual Financing Delay Interest Rate (%)',
  enableUsdPayments: 'Foreign Currency (USD) Tracking',
  hasForeignCurrency: 'Foreign Currency Component',
  ipcTracker: 'Interim Payment Certificates (IPCs)',
  bonds: 'Guarantees & Security Bonds',
  workProgram: 'Work Program Schedule & CPM Activities',
  quantities: 'Major Work Quantities & Accomplishments',
  linear: 'Main Road Linear Progress Diagram',
  linearSpur: 'Spur Road Linear Progress Diagram',
  monthly: 'Monthly Accomplishment Progress Records',
  series: 'Contract Bill Series & Executed Quantities',
  supervisionConsultant: 'Supervision Consultant Agreement & Personnel',
  annual: 'Annual Physical & Financial Accomplishments',
  payment: 'Financial Payment Breakdown',
  rowMetrics: 'Right of Way (ROW) Status & Metrics',
  rowCompensation: 'Right of Way Compensation Schedule',
  utilityCompensation: 'Utility Relocation & Compensation',
  risks: 'Risk Register & Mitigations',
  issues: 'Issue Management & Lessons Learned Log',
  documents: 'Project Documents & Dossier Attachments',
  progressPlan: 'Progress Plan Baseline',
  progressPlanLabels: 'Progress Plan Period Labels',
  progressPlanHistory: 'Progress Comparison History Snapshots',
  kpiMonthlyRecords: 'KPI Monthly Evaluation Records',
  monthlyGradingRecords: 'Monthly Grading & Evaluation Ledger',
  dailySiteLogs: 'Daily Site Logs',
  dailyActivities: 'Daily Site Activities',
  dlpDefects: 'Defect Liability Period (DLP) Register',
  region: 'Regional State',
  regions: 'Assigned Regional States',
  regionLengths: 'Regional Length Allocation',
  aiChatHistory: 'AI Assistant Chat History'
};

function isRawJsonString(str: string): boolean {
  const t = str.trim();
  if (!t) return false;
  if (t.startsWith('{') || t.startsWith('[')) {
    return t.includes('":') || t.length > 40;
  }
  return t.includes('{"') || t.includes('[{"') || (t.includes('":') && t.length > 100);
}

function summarizeRawJsonBlob(rawStr: string, fieldKey?: string): string {
  const trimmed = rawStr.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return `${parsed.length} ${parsed.length === 1 ? 'record' : 'records'}`;
    }
    if (parsed && typeof parsed === 'object') {
      const count = Object.keys(parsed).length;
      if (fieldKey === 'kpiMonthlyRecords') {
        return `${count} monthly ${count === 1 ? 'record' : 'records'}`;
      }
      return `${count} ${count === 1 ? 'entry' : 'entries'}`;
    }
  } catch {
    // Fallback if truncated or not strict JSON
  }
  return 'Updated record';
}

function splitTopLevelAuditSegments(text: string): string[] {
  const segments: string[] = [];
  let braceDepth = 0;
  let bracketDepth = 0;
  let inQuotes = false;
  let escaped = false;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (ch === '{') braceDepth++;
      else if (ch === '}' && braceDepth > 0) braceDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;
      else if (ch === ';' && braceDepth === 0 && bracketDepth === 0) {
        segments.push(text.slice(start, i));
        start = i + 1;
      }
    }
  }
  segments.push(text.slice(start));
  return segments;
}

function findTopLevelArrowIndex(text: string): number {
  let braceDepth = 0;
  let bracketDepth = 0;
  let inQuotes = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (ch === '{') braceDepth++;
      else if (ch === '}' && braceDepth > 0) braceDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;
      else if (ch === '→' && braceDepth === 0 && bracketDepth === 0) {
        return i;
      }
    }
  }
  return -1;
}

export function sanitizeAuditDetailsText(details?: string, sectionName?: string): string {
  if (!details || typeof details !== 'string') return '';
  if (!isRawJsonString(details)) return details;

  const segments = splitTopLevelAuditSegments(details);
  const cleanedSegments: string[] = [];

  segments.forEach(seg => {
    const trimmedSeg = seg.trim();
    if (!trimmedSeg) return;

    if (!isRawJsonString(trimmedSeg)) {
      cleanedSegments.push(trimmedSeg);
      return;
    }

    const colonIdx = trimmedSeg.indexOf(':');
    const rawKey = colonIdx > 0 && colonIdx < 60 ? trimmedSeg.slice(0, colonIdx).trim() : '';
    const fieldLabel = (rawKey && FIELD_LABELS[rawKey]) || rawKey || sectionName || 'Project Records';

    const arrowIdx = findTopLevelArrowIndex(trimmedSeg);
    const targetPart = arrowIdx >= 0
      ? trimmedSeg.slice(arrowIdx + 1).trim()
      : (colonIdx >= 0 ? trimmedSeg.slice(colonIdx + 1).trim() : trimmedSeg);

    let summarySuffix = '';
    if (targetPart.startsWith('{') || targetPart.startsWith('[')) {
      const countSummary = summarizeRawJsonBlob(targetPart, rawKey);
      if (countSummary !== 'Updated record') {
        summarySuffix = ` (${countSummary})`;
      }
    }

    const sentence = `Updated ${fieldLabel}${summarySuffix}`;
    if (!cleanedSegments.includes(sentence)) {
      cleanedSegments.push(sentence);
    }
  });

  return cleanedSegments.length > 0
    ? cleanedSegments.join('; ')
    : `Updated ${sectionName || 'Project Records'}`;
}

export function sanitizeHistoryItem(item: HistoryItem): HistoryItem {
  const cleanDetails = sanitizeAuditDetailsText(item.details, item.section);
  const cleanChanges = Array.isArray(item.changes)
    ? item.changes.map(c => {
        const mappedLabel = FIELD_LABELS[c.field] || (c.label ? FIELD_LABELS[c.label] || c.label : c.field);
        const oldStr = c.oldVal !== undefined && c.oldVal !== null ? String(c.oldVal) : undefined;
        const newStr = c.newVal !== undefined && c.newVal !== null ? String(c.newVal) : undefined;
        return {
          ...c,
          label: mappedLabel,
          oldVal: oldStr && isRawJsonString(oldStr) ? summarizeRawJsonBlob(oldStr, c.field) : c.oldVal,
          newVal: newStr && isRawJsonString(newStr) ? summarizeRawJsonBlob(newStr, c.field) : c.newVal,
          description: c.description ? sanitizeAuditDetailsText(c.description, mappedLabel) : c.description
        };
      })
    : undefined;

  return {
    ...item,
    details: cleanDetails,
    changes: cleanChanges
  };
}

function formatVal(val: any, fieldKey?: string): string {
  if (val === undefined || val === null) return 'None';
  if (typeof val === 'boolean') return val ? 'Yes / Enabled' : 'No / Disabled';
  if (typeof val === 'number') {
    if (fieldKey === 'physicalProgress' || fieldKey === 'financialProgress' || fieldKey === 'annualInterestRate') {
      return `${val.toFixed(2)}%`;
    }
    if (fieldKey === 'lengthKm' || fieldKey === 'spurRoadLengthKm') {
      return `${val.toFixed(2)} Km`;
    }
    if (fieldKey === 'origDays' || fieldKey === 'eotDays' || fieldKey === 'interimEotDays') {
      return `${val} Days`;
    }
    if (fieldKey === 'origAmount') {
      return `${val.toLocaleString()} M ETB`;
    }
    if (fieldKey?.toLowerCase().includes('amount') || fieldKey === 'variation' || fieldKey === 'provisionalSum') {
      return `ETB ${formatAccounting(val, '')}`;
    }
    return val.toLocaleString();
  }
  if (typeof val === 'string') {
    if (isRawJsonString(val) || val.length > 80) {
      return summarizeRawJsonBlob(val, fieldKey);
    }
    return val.trim() === '' ? 'Empty' : val;
  }
  if (Array.isArray(val)) {
    return `${val.length} ${val.length === 1 ? 'record' : 'records'}`;
  }
  if (typeof val === 'object') {
    const count = Object.keys(val).length;
    return `${count} ${count === 1 ? 'entry' : 'entries'}`;
  }
  return String(val);
}

/**
 * Computes deep human-readable audit change items between currentProject and incoming updated fields.
 */
export function generateAuditChangeDetails(
  currentProject: Project,
  fields: Partial<Project>,
  sectionName?: string
): { changes: HistoryChangeDetail[]; summaryDetails: string } {
  const changes: HistoryChangeDetail[] = [];
  const summarySentences: string[] = [];

  const keys = Object.keys(fields) as (keyof Project)[];

  keys.forEach(key => {
    // Ignore internal metadata fields
    if (
      key === 'lastModifiedBy' ||
      key === 'lastModifiedAt' ||
      key === 'lastModifiedSection' ||
      key === 'history' ||
      key === 'approvedBy' ||
      key === 'approvedAt' ||
      key === 'approverRole'
    ) {
      return;
    }

    const oldVal = (currentProject as any)[key];
    const newVal = (fields as any)[key];

    // Check if value actually changed
    if (JSON.stringify(oldVal) === JSON.stringify(newVal)) {
      return;
    }

    const fieldLabel = FIELD_LABELS[key as string] || String(key);

    if (key === 'kpiMonthlyRecords') {
      const oldCount = oldVal && typeof oldVal === 'object' ? Object.keys(oldVal).length : 0;
      const newCount = newVal && typeof newVal === 'object' ? Object.keys(newVal).length : 0;
      const desc = `Updated KPI Monthly Evaluation Records (${newCount} monthly ${newCount === 1 ? 'record' : 'records'})`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldCount} monthly ${oldCount === 1 ? 'record' : 'records'}`,
        newVal: `${newCount} monthly ${newCount === 1 ? 'record' : 'records'}`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'monthlyGradingRecords' && Array.isArray(newVal)) {
      const oldLen = Array.isArray(oldVal) ? oldVal.length : 0;
      const desc = `Updated Monthly Grading & Evaluation Ledger (${newVal.length} monthly ${newVal.length === 1 ? 'record' : 'records'})`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldLen} monthly ${oldLen === 1 ? 'record' : 'records'}`,
        newVal: `${newVal.length} monthly ${newVal.length === 1 ? 'record' : 'records'}`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'progressPlanHistory' && Array.isArray(newVal)) {
      const oldLen = Array.isArray(oldVal) ? oldVal.length : 0;
      const desc = `Updated Progress Comparison History Snapshots (${newVal.length} ${newVal.length === 1 ? 'snapshot' : 'snapshots'})`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldLen} snapshots`,
        newVal: `${newVal.length} snapshots`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    // Specific formatting for complex array/object keys:
    if (key === 'ipcTracker' && Array.isArray(newVal)) {
      const oldIpcs = Array.isArray(oldVal) ? oldVal : [];
      const newIpcs = newVal;
      
      // Look for individual modified IPCs
      const modifiedIpcNotes: string[] = [];
      newIpcs.forEach((item, idx) => {
        const oldItem = oldIpcs.find((o: any) => o.id === item.id || o.paymentNo === item.paymentNo);
        if (!oldItem) {
          modifiedIpcNotes.push(`Added IPC #${item.paymentNo || idx + 1} (Certified: ETB ${formatAccounting(item.certifiedEtb || 0, '')})`);
        } else if (
          oldItem.status !== item.status ||
          oldItem.certifiedEtb !== item.certifiedEtb ||
          oldItem.certifiedUsd !== item.certifiedUsd ||
          oldItem.grossBillEtb !== item.grossBillEtb ||
          oldItem.paymentDate !== item.paymentDate
        ) {
          const parts: string[] = [];
          if (oldItem.status !== item.status) parts.push(`Status: ${oldItem.status} → ${item.status}`);
          if (oldItem.certifiedEtb !== item.certifiedEtb) parts.push(`ETB: ${formatAccounting(oldItem.certifiedEtb || 0, '')} → ${formatAccounting(item.certifiedEtb || 0, '')}`);
          if (oldItem.certifiedUsd !== item.certifiedUsd) parts.push(`USD: $${formatAccounting(oldItem.certifiedUsd || 0, '')} → $${formatAccounting(item.certifiedUsd || 0, '')}`);
          if (oldItem.paymentDate !== item.paymentDate) parts.push(`Paid Date: ${oldItem.paymentDate || 'Unpaid'} → ${item.paymentDate || 'Unpaid'}`);
          
          modifiedIpcNotes.push(`Modified IPC #${item.paymentNo || idx + 1} (${parts.join(', ') || 'Updated data'})`);
        }
      });

      const desc = modifiedIpcNotes.length > 0 
        ? modifiedIpcNotes.slice(0, 3).join('; ') + (modifiedIpcNotes.length > 3 ? ` (+${modifiedIpcNotes.length - 3} more)` : '')
        : `Updated IPC Claim records (${newIpcs.length} total IPCs)`;

      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldIpcs.length} IPCs`,
        newVal: `${newIpcs.length} IPCs`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'bonds' && Array.isArray(newVal)) {
      const oldBonds = Array.isArray(oldVal) ? oldVal : [];
      const newBonds = newVal;
      const modifiedBonds: string[] = [];

      newBonds.forEach((b) => {
        const oldB = oldBonds.find((o: any) => o.sno === b.sno || o.type === b.type);
        if (!oldB) {
          modifiedBonds.push(`Added ${b.type || 'Bond'} (ETB ${formatAccounting(b.amount || 0, '')})`);
        } else if (oldB.amount !== b.amount || oldB.bank !== b.bank || (oldB as any).expiryDate !== (b as any).expiryDate) {
          modifiedBonds.push(`Updated ${b.type || 'Bond'}: ETB ${formatAccounting(b.amount || 0, '')}, ${b.bank || 'Bank'}`);
        }
      });

      const desc = modifiedBonds.length > 0
        ? modifiedBonds.join('; ')
        : `Updated Security Guarantees & Bonds (${newBonds.length} records)`;

      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldBonds.length} Bonds`,
        newVal: `${newBonds.length} Bonds`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'workProgram' && Array.isArray(newVal)) {
      const oldWp = Array.isArray(oldVal) ? oldVal : [];
      const desc = `Updated Work Program CPM Activities (${newVal.length} activities scheduled)`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldWp.length} activities`,
        newVal: `${newVal.length} activities`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'quantities' && Array.isArray(newVal)) {
      const oldQ = Array.isArray(oldVal) ? oldVal : [];
      const modifiedQ: string[] = [];
      newVal.forEach((q, idx) => {
        const oq = oldQ.find((o: any) => o.itemNo === q.itemNo || o.name === q.name);
        if (oq && (oq.exec !== q.exec || oq.contractQty !== q.contractQty)) {
          modifiedQ.push(`${q.name || `Item ${idx+1}`}: ${oq.exec || 0} → ${q.exec || 0} ${q.unit || ''}`);
        }
      });

      const desc = modifiedQ.length > 0
        ? `Modified Quantities: ${modifiedQ.slice(0, 3).join('; ')}${modifiedQ.length > 3 ? ` (+${modifiedQ.length - 3} more)` : ''}`
        : `Updated Quantities Schedule (${newVal.length} items)`;

      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${oldQ.length} items`,
        newVal: `${newVal.length} items`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'supervisionConsultant' && typeof newVal === 'object' && newVal !== null) {
      const oldSc = (typeof oldVal === 'object' && oldVal !== null) ? oldVal : {};
      const parts: string[] = [];
      if (newVal.firmName && newVal.firmName !== oldSc.firmName) {
        parts.push(`Firm: "${newVal.firmName}"`);
      }
      if (Array.isArray(newVal.personnel)) {
        parts.push(`${newVal.personnel.length} Staff`);
      }
      if (Array.isArray(newVal.invoices)) {
        parts.push(`${newVal.invoices.length} Invoices`);
      }
      const desc = `Updated Supervision Agreement (${parts.join(', ') || 'Consultant details'})`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: oldSc.firmName || 'Previous Info',
        newVal: newVal.firmName || 'Updated Info',
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'linear' || key === 'linearSpur') {
      const desc = `Updated ${key === 'linearSpur' ? 'Spur Road' : 'Main Road'} Linear Diagram Layer Execution`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: 'Previous diagram state',
        newVal: 'Updated layer chainage segments',
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'monthly' && Array.isArray(newVal)) {
      const desc = `Updated Monthly Accomplishment Progress Records (${newVal.length} monthly records)`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${(oldVal || []).length} monthly rows`,
        newVal: `${newVal.length} monthly rows`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (key === 'series' && Array.isArray(newVal)) {
      const desc = `Updated Contract Series Breakdown (${newVal.length} Bill Series items)`;
      changes.push({
        field: key,
        label: fieldLabel,
        oldVal: `${(oldVal || []).length} items`,
        newVal: `${newVal.length} items`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (Array.isArray(newVal)) {
      const oldLen = Array.isArray(oldVal) ? oldVal.length : 0;
      const desc = `Updated ${fieldLabel} (${newVal.length} ${newVal.length === 1 ? 'record' : 'records'})`;
      changes.push({
        field: key as string,
        label: fieldLabel,
        oldVal: `${oldLen} ${oldLen === 1 ? 'record' : 'records'}`,
        newVal: `${newVal.length} ${newVal.length === 1 ? 'record' : 'records'}`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    if (typeof newVal === 'object' && newVal !== null) {
      const oldCount = oldVal && typeof oldVal === 'object' ? Object.keys(oldVal).length : 0;
      const newCount = Object.keys(newVal).length;
      const desc = `Updated ${fieldLabel} (${newCount} ${newCount === 1 ? 'entry' : 'entries'})`;
      changes.push({
        field: key as string,
        label: fieldLabel,
        oldVal: oldVal ? `${oldCount} ${oldCount === 1 ? 'entry' : 'entries'}` : 'None',
        newVal: `${newCount} ${newCount === 1 ? 'entry' : 'entries'}`,
        description: desc
      });
      summarySentences.push(desc);
      return;
    }

    // Scalar / standard fields
    const formattedOld = formatVal(oldVal, key as string);
    const formattedNew = formatVal(newVal, key as string);
    const desc = `${fieldLabel}: ${formattedOld} → ${formattedNew}`;

    changes.push({
      field: key as string,
      label: fieldLabel,
      oldVal: formattedOld,
      newVal: formattedNew,
      description: desc
    });

    summarySentences.push(desc);
  });

  const summaryDetails = summarySentences.length > 0
    ? summarySentences.join('; ')
    : (sectionName ? `Updated records in ${sectionName}` : 'Updated project details');

  return { changes, summaryDetails };
}

/**
 * Builds a complete new HistoryItem with detailed changelog and retains up to maxEntries (defaults to 150, at least 100).
 */
export function createProjectHistoryEntry(
  currentProject: Project,
  fields: Partial<Project>,
  sectionName: string,
  cleanHistProgress: number,
  currentUser: { username: string; role?: string },
  maxEntries = 150
): HistoryItem[] {
  // If explicitly clearing history
  if (fields.history !== undefined && Array.isArray(fields.history) && fields.history.length === 0) {
    return [];
  }

  const { changes, summaryDetails } = generateAuditChangeDetails(currentProject, fields, sectionName);

  let finalDetails = summaryDetails;
  if (changes.length === 0) {
    finalDetails = sectionName 
      ? `Audit Snapshot recorded for ${sectionName}` 
      : `Manual audit milestone snapshot saved by ${currentUser.username}`;
  }

  const newEntry: HistoryItem = {
    id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: new Date().toLocaleString(),
    user: currentUser.username,
    role: currentUser.role,
    section: sectionName || 'General',
    physicalProgress: cleanHistProgress,
    details: finalDetails,
    changes: changes.length > 0 ? changes : undefined
  };

  const existingHistory = Array.isArray(currentProject.history) ? currentProject.history : [];

  return [newEntry, ...existingHistory].slice(0, Math.max(100, maxEntries));
}
