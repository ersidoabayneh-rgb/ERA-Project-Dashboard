import { Project, RowMetric, RowStatusItem } from '../types';

const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

export function normalizeRowSectionStatus(status?: string): string {
  const s = (status || '').trim();
  if (s === 'Fully Cleared') return 'Fully Handover';
  if (s === 'Partially Cleared') return 'Partially Handover';
  if (s === 'Not Cleared') return 'Not Handover';
  return s || 'Not Handover';
}

export function isRowSectionFullyHandedOver(status?: string): boolean {
  return normalizeRowSectionStatus(status) === 'Fully Handover';
}

export function parseRowKmChainage(str?: string): number | null {
  if (!str) return null;
  const clean = str.toLowerCase().replace(/km/g, '').replace(/,/g, '').replace(/\s+/g, '');
  if (!clean) return null;
  if (clean.includes('+')) {
    const parts = clean.split('+');
    const km = parseFloat(parts[0]);
    const m = parseFloat(parts[1]);
    if (Number.isNaN(km) && Number.isNaN(m)) return null;
    return (Number.isNaN(km) ? 0 : km) + (Number.isNaN(m) ? 0 : m) / 1000;
  }
  const val = parseFloat(clean);
  return Number.isNaN(val) ? null : val;
}

export function parseRowSectionLengthKm(item: Pick<RowStatusItem, 'length' | 'from' | 'to'>): number {
  const raw = (item.length || '').toString().toLowerCase().replace(/km/g, '').replace(/,/g, '').trim();
  const parsed = parseFloat(raw);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  const fromKm = parseRowKmChainage(item.from);
  const toKm = parseRowKmChainage(item.to);
  if (fromKm !== null && toKm !== null) {
    const diff = Math.abs(toKm - fromKm);
    if (Number.isFinite(diff) && diff > 0) {
      return diff;
    }
  }
  return 0;
}

export function getRowSectionRoadType(item: Pick<RowStatusItem, 'roadType'>): 'main' | 'spur' {
  return item.roadType === 'spur' ? 'spur' : 'main';
}

export function filterActiveRowSections(
  rowStatus: RowStatusItem[] = [],
  hasSpurRoad: boolean = true
): RowStatusItem[] {
  if (hasSpurRoad === false) {
    return rowStatus.filter((s) => getRowSectionRoadType(s) === 'main');
  }
  return rowStatus;
}

/**
 * Returns the ROW sections considered requested by the contractor.
 * If any section has a contractorRequestDate recorded, only sections with a request date count;
 * otherwise all logged ROW sections are treated as contractor-requested (legacy compatibility).
 */
export function getRequestedRowSections(rowStatus: RowStatusItem[] = []): RowStatusItem[] {
  const anyHasRequestDate = rowStatus.some((s) => Boolean(s.contractorRequestDate && s.contractorRequestDate.trim()));
  if (anyHasRequestDate) {
    return rowStatus.filter((s) => Boolean(s.contractorRequestDate && s.contractorRequestDate.trim()));
  }
  return rowStatus;
}

export interface RowRoadBreakdown {
  requestedKm: number;
  clearedKm: number;
  pendingKm: number;
  clearanceRatePct: number;
  requestedCount: number;
  handedOverCount: number;
  partialCount: number;
  totalSections: number;
}

export function computeRowBreakdownForSections(
  sections: RowStatusItem[] = [],
  fallbackTargetKm: number = 0
): RowRoadBreakdown {
  const requestedSections = getRequestedRowSections(sections);
  const handedOverSections = requestedSections.filter((s) => isRowSectionFullyHandedOver(s.status));
  const partialSections = requestedSections.filter((s) => normalizeRowSectionStatus(s.status) === 'Partially Handover');

  const requestedKm = round2(
    requestedSections.reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );
  const clearedKm = round2(
    handedOverSections.reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );
  const denominatorKm = requestedKm > 0 ? requestedKm : fallbackTargetKm;
  const pendingKm = Math.max(0, round2(requestedKm - clearedKm));
  const clearanceRatePct = denominatorKm > 0 ? (clearedKm / denominatorKm) * 100 : 0;

  return {
    requestedKm,
    clearedKm,
    pendingKm,
    clearanceRatePct,
    requestedCount: requestedSections.length,
    handedOverCount: handedOverSections.length,
    partialCount: partialSections.length,
    totalSections: sections.length,
  };
}

export interface EffectiveRowEvaluation {
  requestedKm: number;
  clearedKm: number;
  pendingKm: number;
  denominatorKm: number;
  clearanceRatePct: number;
  isLinkedToSections: boolean;
  requestedCount: number;
  handedOverCount: number;
  partialCount: number;
  totalSections: number;
  main: RowRoadBreakdown;
  spur: RowRoadBreakdown;
}

/**
 * Computes authoritative ROW evaluation totals linked directly from the ROW Status section tracker:
 * - requestedKm = sum of lengths of contractor-requested sections
 * - clearedKm   = sum of lengths of those requested sections that are Fully Handover / Fully Cleared
 * Excludes Spur Road sections when project.hasSpurRoad === false (without deleting saved spur rows).
 * Falls back to project.rowMetrics when no active section rows with positive length are logged.
 */
export function getEffectiveRowEvaluation(
  project: Pick<Project, 'rowStatus' | 'rowMetrics' | 'lengthKm' | 'hasSpurRoad' | 'spurRoadLengthKm'>
): EffectiveRowEvaluation {
  const allSections = project.rowStatus || [];
  const hasSpur = project.hasSpurRoad !== false;
  const sections = filterActiveRowSections(allSections, hasSpur);
  const metrics = project.rowMetrics || [];

  const spurTargetKm = hasSpur ? (project.spurRoadLengthKm || 0) : 0;
  const mainTargetKm = Math.max(0, round2((project.lengthKm || 0) - spurTargetKm));

  const mainSections = allSections.filter((s) => getRowSectionRoadType(s) === 'main');
  const spurSections = allSections.filter((s) => getRowSectionRoadType(s) === 'spur');
  const main = computeRowBreakdownForSections(mainSections, mainTargetKm);
  const spur = computeRowBreakdownForSections(spurSections, spurTargetKm);

  const requestedSections = getRequestedRowSections(sections);
  const handedOverSections = requestedSections.filter((s) => isRowSectionFullyHandedOver(s.status));
  const partialSections = requestedSections.filter((s) => normalizeRowSectionStatus(s.status) === 'Partially Handover');

  const linkedRequestedKm = round2(
    requestedSections.reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );
  const linkedClearedKm = round2(
    handedOverSections.reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );

  const isLinkedToSections = sections.length > 0 && linkedRequestedKm > 0;

  const fallbackRequestedKm = metrics.find((m) => m.name === 'ROW Request By Contractor')?.value || 0;
  const fallbackClearedKm = metrics.find((m) => m.name === 'ROW Obstruction free Section')?.value || 0;

  const requestedKm = isLinkedToSections ? linkedRequestedKm : fallbackRequestedKm;
  const clearedKm = isLinkedToSections ? linkedClearedKm : fallbackClearedKm;

  const denominatorKm = requestedKm > 0 ? requestedKm : (project.lengthKm || 0);
  const pendingKm = Math.max(0, round2(requestedKm - clearedKm));
  const clearanceRatePct = denominatorKm > 0 ? (clearedKm / denominatorKm) * 100 : 0;

  return {
    requestedKm,
    clearedKm,
    pendingKm,
    denominatorKm,
    clearanceRatePct,
    isLinkedToSections,
    requestedCount: requestedSections.length,
    handedOverCount: handedOverSections.length,
    partialCount: partialSections.length,
    totalSections: sections.length,
    main,
    spur,
  };
}

/**
 * Synchronizes 'ROW Request By Contractor' and 'ROW Obstruction free Section' in rowMetrics
 * from the ROW status section tracker when section data exists.
 */
export function syncRowMetricsFromSections(
  rowMetrics: RowMetric[] = [],
  rowStatus: RowStatusItem[] = [],
  hasSpurRoad: boolean = true
): RowMetric[] {
  const activeSections = filterActiveRowSections(rowStatus || [], hasSpurRoad);
  if (!activeSections || activeSections.length === 0) return rowMetrics;

  const requestedSections = getRequestedRowSections(activeSections);
  const requestedKm = round2(
    requestedSections.reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );
  if (requestedKm <= 0) return rowMetrics;

  const clearedKm = round2(
    requestedSections
      .filter((s) => isRowSectionFullyHandedOver(s.status))
      .reduce((sum, s) => sum + parseRowSectionLengthKm(s), 0)
  );

  return rowMetrics.map((m) => {
    if (m.name === 'ROW Request By Contractor') {
      return { ...m, value: requestedKm };
    }
    if (m.name === 'ROW Obstruction free Section') {
      return { ...m, value: clearedKm };
    }
    return m;
  });
}
