import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  Eye, EyeOff, Plus, RotateCcw, Trash2, Filter, Check,
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Truck, AlertTriangle, X, Sliders
} from 'lucide-react';
import { Project, DailyActivityRecord } from '../types';
import { WorkRegisterSectionDef, matchesActivityStatusFilter } from './DailyActivitiesView';
import HorizontalScrollBar from './HorizontalScrollBar';

export const PIPE_CONSTRUCTION_STAGES = [
  'Excavation',
  'Masonry inlet/outlet',
  'Paved Water way',
  'Pipe Installation',
  'Back fill'
] as const;
export type PipeConstructionStage = typeof PIPE_CONSTRUCTION_STAGES[number];

export const BOX_CULVERT_STAGES = [
  'Excavation & Blinding',
  'Bottom Slab',
  'Walls & Stem',
  'Top Slab',
  'Wingwalls & Apron',
  'Backfill'
] as const;
export type BoxCulvertStage = typeof BOX_CULVERT_STAGES[number];

export const SLAB_CULVERT_STAGES = [
  'Excavation & Footing',
  'Abutment Walls',
  'RC Deck Slab',
  'Wingwalls & Parapet',
  'Bed Pitching',
  'Backfill'
] as const;
export type SlabCulvertStage = typeof SLAB_CULVERT_STAGES[number];

export const BRIDGE_CONSTRUCTION_STAGES = [
  'Foundation',
  'Abutment',
  'Pier',
  'Box girder / T-girder',
  'Slab',
  'Approach & Bearings'
] as const;
export type BridgeConstructionStage = typeof BRIDGE_CONSTRUCTION_STAGES[number];

export const PRESET_PIPE_LOCATIONS: string[] = [];

export const PRESET_BOX_CULVERT_LOCATIONS: string[] = [];

export const PRESET_SLAB_CULVERT_LOCATIONS: string[] = [];

export const PRESET_BRIDGE_LOCATIONS: string[] = [];

export type SubTableKey = 'pipe' | 'box' | 'slab' | 'bridge';

export const STRUCTURE_STAGE_LABELS: Record<SubTableKey, readonly string[]> = {
  pipe: PIPE_CONSTRUCTION_STAGES,
  box: BOX_CULVERT_STAGES,
  slab: SLAB_CULVERT_STAGES,
  bridge: BRIDGE_CONSTRUCTION_STAGES
};

export const DEFAULT_STRUCTURE_STAGE_WEIGHTS: Record<SubTableKey, number[]> = {
  pipe: [20, 20, 20, 20, 20],
  box: [16.67, 16.67, 16.67, 16.67, 16.66, 16.66],
  slab: [16.67, 16.67, 16.67, 16.67, 16.66, 16.66],
  bridge: [16.67, 16.67, 16.67, 16.67, 16.66, 16.66]
};

export function resolveStructureWeightsPct(
  structType: SubTableKey,
  customWeights?: number[],
  projectDefaultWeights?: number[]
): number[] {
  const n = STRUCTURE_STAGE_LABELS[structType].length;
  const pickValid = (arr?: number[]): number[] | null => {
    if (!Array.isArray(arr) || arr.length !== n) return null;
    const cleaned = arr.map(v => Math.max(0, Number(v) || 0));
    const sum = cleaned.reduce((a, b) => a + b, 0);
    return sum > 0 ? cleaned : null;
  };
  return (
    pickValid(customWeights) ||
    pickValid(projectDefaultWeights) ||
    [...DEFAULT_STRUCTURE_STAGE_WEIGHTS[structType]]
  );
}

export function normalizeWeightsToOne(weightsPct: number[]): number[] {
  const n = weightsPct.length || 1;
  const cleaned = weightsPct.map(v => Math.max(0, Number(v) || 0));
  const sum = cleaned.reduce((a, b) => a + b, 0);
  if (sum <= 0) return Array(n).fill(1 / n);
  return cleaned.map(w => w / sum);
}

export function formatWeightBadge(weightFraction: number): string {
  const pct = weightFraction * 100;
  return Number.isInteger(Number(pct.toFixed(1))) ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
}

export function getStructureStageValues(
  structType: SubTableKey,
  act?: DailyActivityRecord,
  fallbackPct: number = 0
): number[] {
  if (!act) {
    return Array(STRUCTURE_STAGE_LABELS[structType].length).fill(fallbackPct);
  }
  if (structType === 'pipe') {
    return [
      act.pipeExcavationPct ?? fallbackPct,
      act.pipeMasonryPct ?? fallbackPct,
      act.pipePavedWaterwayPct ?? fallbackPct,
      act.pipeInstallationPct ?? fallbackPct,
      act.pipeBackfillPct ?? fallbackPct
    ];
  }
  if (structType === 'box') {
    return [
      act.boxExcavationPct ?? fallbackPct,
      act.boxBottomSlabPct ?? fallbackPct,
      act.boxWallsPct ?? fallbackPct,
      act.boxTopSlabPct ?? fallbackPct,
      act.boxWingwallsPct ?? fallbackPct,
      act.boxBackfillPct ?? fallbackPct
    ];
  }
  if (structType === 'slab') {
    return [
      act.slabExcavationPct ?? fallbackPct,
      act.slabAbutmentPct ?? fallbackPct,
      act.slabDeckPct ?? fallbackPct,
      act.slabWingwallsPct ?? fallbackPct,
      act.slabPitchingPct ?? fallbackPct,
      act.slabBackfillPct ?? fallbackPct
    ];
  }
  return [
    act.bridgeFoundationPct ?? fallbackPct,
    act.bridgeAbutmentPct ?? fallbackPct,
    act.bridgePierPct ?? fallbackPct,
    act.bridgeGirderPct ?? fallbackPct,
    act.bridgeSlabPct ?? fallbackPct,
    act.bridgeApproachPct ?? fallbackPct
  ];
}

function hasExplicitStageFields(structType: SubTableKey, act?: DailyActivityRecord): boolean {
  if (!act) return false;
  if (structType === 'pipe') {
    return (
      act.pipeExcavationPct !== undefined ||
      act.pipeMasonryPct !== undefined ||
      act.pipePavedWaterwayPct !== undefined ||
      act.pipeInstallationPct !== undefined ||
      act.pipeBackfillPct !== undefined
    );
  }
  if (structType === 'box') {
    return (
      act.boxExcavationPct !== undefined ||
      act.boxBottomSlabPct !== undefined ||
      act.boxWallsPct !== undefined ||
      act.boxTopSlabPct !== undefined ||
      act.boxWingwallsPct !== undefined ||
      act.boxBackfillPct !== undefined
    );
  }
  if (structType === 'slab') {
    return (
      act.slabExcavationPct !== undefined ||
      act.slabAbutmentPct !== undefined ||
      act.slabDeckPct !== undefined ||
      act.slabWingwallsPct !== undefined ||
      act.slabPitchingPct !== undefined ||
      act.slabBackfillPct !== undefined
    );
  }
  return (
    act.bridgeFoundationPct !== undefined ||
    act.bridgeAbutmentPct !== undefined ||
    act.bridgePierPct !== undefined ||
    act.bridgeGirderPct !== undefined ||
    act.bridgeSlabPct !== undefined ||
    act.bridgeApproachPct !== undefined
  );
}

export interface SubTableColDef {
  key: string;
  label: string;
  defaultWidth: number;
  headerClass: string;
  stageIndex?: number;
  stageTitle?: string;
}

export const SUB_TABLE_COLS: Record<SubTableKey, SubTableColDef[]> = {
  pipe: [
    { key: 'location', label: 'Pipe Location', defaultWidth: 146, headerClass: 'text-center bg-slate-100 dark:bg-slate-800' },
    { key: 'selectedStage', label: 'Selected Stage (Today)', defaultWidth: 172, headerClass: 'text-center bg-blue-100/70 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200' },
    { key: 'excavation', label: 'Excavation', stageIndex: 0, stageTitle: 'Excavation', defaultWidth: 96, headerClass: 'text-center' },
    { key: 'masonry', label: 'Masonry', stageIndex: 1, stageTitle: 'Masonry', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'pavedWaterway', label: 'Paved Waterway', stageIndex: 2, stageTitle: 'Paved Waterway', defaultWidth: 108, headerClass: 'text-center' },
    { key: 'installation', label: 'Pipe Installation', stageIndex: 3, stageTitle: 'Pipe Installation', defaultWidth: 108, headerClass: 'text-center' },
    { key: 'backfill', label: 'Backfill', stageIndex: 4, stageTitle: 'Backfill', defaultWidth: 92, headerClass: 'text-center' },
    { key: 'previous', label: 'Previous', defaultWidth: 78, headerClass: 'text-center text-slate-600 dark:text-slate-400' },
    { key: 'dailyProgress', label: 'Daily Progress', defaultWidth: 86, headerClass: 'text-center text-blue-700 dark:text-blue-300' },
    { key: 'toDate', label: 'To Date (% / No.)', defaultWidth: 98, headerClass: 'text-center text-rose-700 dark:text-rose-400' },
    { key: 'dailyExecuted', label: 'Daily Executed (No.)', defaultWidth: 116, headerClass: 'text-center' }
  ],
  box: [
    { key: 'location', label: 'Box Culvert Location', defaultWidth: 184, headerClass: 'text-center bg-slate-100 dark:bg-slate-800' },
    { key: 'selectedStage', label: 'Selected Stage (Today)', defaultWidth: 172, headerClass: 'text-center bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 font-bold' },
    { key: 'excavation', label: 'Excavation & Blinding', stageIndex: 0, stageTitle: 'Excavation & Blinding', defaultWidth: 116, headerClass: 'text-center' },
    { key: 'bottomSlab', label: 'Bottom Slab', stageIndex: 1, stageTitle: 'Bottom Slab', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'walls', label: 'Walls & Stem', stageIndex: 2, stageTitle: 'Walls & Stem', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'topSlab', label: 'Top Slab', stageIndex: 3, stageTitle: 'Top Slab', defaultWidth: 96, headerClass: 'text-center' },
    { key: 'wingwalls', label: 'Wingwalls & Apron', stageIndex: 4, stageTitle: 'Wingwalls & Apron', defaultWidth: 116, headerClass: 'text-center' },
    { key: 'backfill', label: 'Backfill', stageIndex: 5, stageTitle: 'Backfill', defaultWidth: 94, headerClass: 'text-center' },
    { key: 'previous', label: 'Previous', defaultWidth: 78, headerClass: 'text-center text-slate-600 dark:text-slate-400' },
    { key: 'dailyProgress', label: 'Daily Progress', defaultWidth: 86, headerClass: 'text-center text-emerald-700 dark:text-emerald-300' },
    { key: 'toDate', label: 'To Date (% / No.)', defaultWidth: 98, headerClass: 'text-center text-rose-700 dark:text-rose-400' },
    { key: 'dailyExecuted', label: 'Daily Executed (No.)', defaultWidth: 116, headerClass: 'text-center' }
  ],
  slab: [
    { key: 'location', label: 'Slab Culvert Location', defaultWidth: 184, headerClass: 'text-center bg-slate-100 dark:bg-slate-800' },
    { key: 'selectedStage', label: 'Selected Stage (Today)', defaultWidth: 172, headerClass: 'text-center bg-indigo-100/80 dark:bg-indigo-950/60 text-indigo-950 dark:text-indigo-200 font-bold' },
    { key: 'excavation', label: 'Excavation & Footing', stageIndex: 0, stageTitle: 'Excavation & Footing', defaultWidth: 116, headerClass: 'text-center' },
    { key: 'abutment', label: 'Abutment Walls', stageIndex: 1, stageTitle: 'Abutment Walls', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'deckSlab', label: 'RC Deck Slab', stageIndex: 2, stageTitle: 'RC Deck Slab', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'wingwalls', label: 'Wingwalls & Parapet', stageIndex: 3, stageTitle: 'Wingwalls & Parapet', defaultWidth: 116, headerClass: 'text-center' },
    { key: 'pitching', label: 'Bed Pitching', stageIndex: 4, stageTitle: 'Bed Pitching', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'backfill', label: 'Backfill', stageIndex: 5, stageTitle: 'Backfill', defaultWidth: 94, headerClass: 'text-center' },
    { key: 'previous', label: 'Previous', defaultWidth: 78, headerClass: 'text-center text-slate-600 dark:text-slate-400' },
    { key: 'dailyProgress', label: 'Daily Progress', defaultWidth: 86, headerClass: 'text-center text-indigo-700 dark:text-indigo-300' },
    { key: 'toDate', label: 'To Date (% / No.)', defaultWidth: 98, headerClass: 'text-center text-rose-700 dark:text-rose-400' },
    { key: 'dailyExecuted', label: 'Daily Executed (No.)', defaultWidth: 116, headerClass: 'text-center' }
  ],
  bridge: [
    { key: 'location', label: 'Bridge Location', defaultWidth: 184, headerClass: 'text-center bg-slate-100 dark:bg-slate-800' },
    { key: 'selectedStage', label: 'Selected Stage (Today)', defaultWidth: 172, headerClass: 'text-center bg-amber-100/80 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 font-bold' },
    { key: 'foundation', label: 'Foundation', stageIndex: 0, stageTitle: 'Foundation', defaultWidth: 102, headerClass: 'text-center' },
    { key: 'abutment', label: 'Abutment', stageIndex: 1, stageTitle: 'Abutment', defaultWidth: 98, headerClass: 'text-center' },
    { key: 'pier', label: 'Pier', stageIndex: 2, stageTitle: 'Pier', defaultWidth: 94, headerClass: 'text-center' },
    { key: 'girder', label: 'Box / T-girder', stageIndex: 3, stageTitle: 'Box / T-girder', defaultWidth: 108, headerClass: 'text-center' },
    { key: 'slab', label: 'Slab', stageIndex: 4, stageTitle: 'Slab', defaultWidth: 94, headerClass: 'text-center' },
    { key: 'approach', label: 'Approach & Bearings', stageIndex: 5, stageTitle: 'Approach & Bearings', defaultWidth: 118, headerClass: 'text-center' },
    { key: 'previous', label: 'Previous', defaultWidth: 78, headerClass: 'text-center text-slate-600 dark:text-slate-400' },
    { key: 'dailyProgress', label: 'Daily Progress', defaultWidth: 86, headerClass: 'text-center text-amber-700 dark:text-amber-300' },
    { key: 'toDate', label: 'To Date (% / No.)', defaultWidth: 98, headerClass: 'text-center text-rose-700 dark:text-rose-400' },
    { key: 'dailyExecuted', label: 'Daily Executed (No.)', defaultWidth: 116, headerClass: 'text-center' }
  ]
};

export interface StructureStageMetrics {
  stageWeight: number;
  stageWeightPct: number;
  stageWeightsPct: number[];
  normalizedWeights: number[];
  weightSumPct: number;
  weightedStageFractions: number[];
  toDatePct: number;
  toDateNo: number;
  previousPct: number;
  previousNo: number;
  dailyProgressPct: number;
  dailyExecutedNo: number;
  isComplete: boolean;
}

export function computeStructureStageMetrics(
  structType: SubTableKey,
  stages: number[],
  previousPctFallback: number = 0,
  priorRecord?: DailyActivityRecord,
  customWeights?: number[]
): StructureStageMetrics {
  const n = stages.length || 1;
  const stageWeightsPct = resolveStructureWeightsPct(structType, customWeights);
  const weightSumPct = Number(stageWeightsPct.reduce((a, b) => a + b, 0).toFixed(2));
  const normalizedWeights = normalizeWeightsToOne(stageWeightsPct);
  const stageWeight = normalizedWeights[0] ?? 1 / n;
  const stageWeightPct = Number((stageWeight * 100).toFixed(2));

  const clampedStages = stages.map(p => Math.min(100, Math.max(0, Number(p) || 0)));
  const weightedStageFractions = clampedStages.map((p, idx) => (p / 100) * (normalizedWeights[idx] ?? 1 / n));
  const sumFractions = weightedStageFractions.reduce((acc, v) => acc + v, 0);
  const isComplete = clampedStages.length > 0 && clampedStages.every(p => p >= 100);

  // When every sub-activity is 100%, structure completion converts strictly to 1 (1.0000 No.) and 100%.
  const toDateNo = isComplete ? 1 : Math.min(1, Math.max(0, Number(sumFractions.toFixed(4))));
  const toDatePct = isComplete ? 100 : Math.min(100, Math.max(0, Number((sumFractions * 100).toFixed(2))));

  let previousPct = Math.min(100, Math.max(0, Number(previousPctFallback) || 0));
  let previousNo = Math.min(1, Math.max(0, Number((previousPct / 100).toFixed(4))));

  if (priorRecord) {
    if (hasExplicitStageFields(structType, priorRecord)) {
      const priorStages = getStructureStageValues(structType, priorRecord, 0).map(p =>
        Math.min(100, Math.max(0, Number(p) || 0))
      );
      const priorWeightsPct = resolveStructureWeightsPct(
        structType,
        priorRecord.stageWeights,
        stageWeightsPct
      );
      const priorNorm = normalizeWeightsToOne(priorWeightsPct);
      const priorSum = priorStages.reduce((acc, p, idx) => acc + (p / 100) * (priorNorm[idx] ?? 1 / n), 0);
      const priorComplete = priorStages.length > 0 && priorStages.every(p => p >= 100);
      previousNo = priorComplete ? 1 : Math.min(1, Math.max(0, Number(priorSum.toFixed(4))));
      previousPct = priorComplete ? 100 : Math.min(100, Math.max(0, Number((priorSum * 100).toFixed(2))));
    } else if (priorRecord.structureToDateNo !== undefined && !isNaN(Number(priorRecord.structureToDateNo))) {
      previousNo = Math.min(1, Math.max(0, Number(Number(priorRecord.structureToDateNo).toFixed(4))));
      previousPct = Math.min(100, Math.max(0, Number((previousNo * 100).toFixed(2))));
    } else {
      const fallbackToDate =
        structType === 'bridge' ? priorRecord.bridgeToDate : priorRecord.pipeToDatePct;
      if (fallbackToDate !== undefined && !isNaN(Number(fallbackToDate))) {
        previousPct = Math.min(100, Math.max(0, Number(fallbackToDate)));
        previousNo = Math.min(1, Math.max(0, Number((previousPct / 100).toFixed(4))));
      }
    }
  }

  const dailyProgressPct = Math.max(0, Number((toDatePct - previousPct).toFixed(2)));
  const dailyExecutedNo = Math.max(0, Number((toDateNo - previousNo).toFixed(4)));

  return {
    stageWeight,
    stageWeightPct,
    stageWeightsPct,
    normalizedWeights,
    weightSumPct,
    weightedStageFractions,
    toDatePct,
    toDateNo,
    previousPct,
    previousNo,
    dailyProgressPct,
    dailyExecutedNo,
    isComplete
  };
}

export function normalizeLocationKey(loc?: string | null): string {
  return (loc || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanLocationLabel(loc?: string | null): string {
  return (loc || '').trim().replace(/\s+/g, ' ');
}

export function dedupeLocations(locs: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of locs) {
    const cleaned = cleanLocationLabel(raw);
    if (!cleaned) continue;
    const key = normalizeLocationKey(cleaned);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

export function matchesStructureActivity(a: DailyActivityRecord, structType: SubTableKey): boolean {
  const isLegacyBridge = a.activityType === '15' && Boolean(a.bridgeLocation || a.bridgeSelectedStage);
  if (structType === 'bridge') {
    return a.activityType === '17' || isLegacyBridge;
  }
  if (structType === 'pipe') {
    return a.activityType === '14' || Boolean(a.pipeLocation && !a.boxCulvertLocation && !a.slabCulvertLocation && !a.bridgeLocation);
  }
  if (structType === 'box') {
    if (isLegacyBridge) return false;
    return a.activityType === '15' || a.activityType === '14.1' || Boolean(a.boxCulvertLocation && !a.bridgeLocation);
  }
  return a.activityType === '16' || a.activityType === '14.2' || Boolean(a.slabCulvertLocation);
}

export function getStructureActivityLocation(a: DailyActivityRecord, structType: SubTableKey): string {
  if (structType === 'pipe') return a.pipeLocation || a.startStationKm || '';
  if (structType === 'box') return a.boxCulvertLocation || a.startStationKm || '';
  if (structType === 'slab') return a.slabCulvertLocation || a.startStationKm || '';
  return a.bridgeLocation || a.startStationKm || '';
}

export function findDuplicateStructureLocation(
  allActivities: DailyActivityRecord[],
  structType: SubTableKey,
  candidateLoc: string,
  date: string,
  excludeActId?: string
): DailyActivityRecord | undefined {
  const targetKey = normalizeLocationKey(candidateLoc);
  if (!targetKey) return undefined;
  return allActivities.find(a => {
    if (excludeActId && a.id === excludeActId) return false;
    if (a.date !== date) return false;
    if (!matchesStructureActivity(a, structType)) return false;
    return normalizeLocationKey(getStructureActivityLocation(a, structType)) === targetKey;
  });
}

export function generateUniqueStructureLocation(
  allActivities: DailyActivityRecord[],
  structType: SubTableKey,
  date: string,
  basePreset?: string
): string {
  const existingKeys = new Set(
    allActivities
      .filter(a => a.date === date && matchesStructureActivity(a, structType))
      .map(a => normalizeLocationKey(getStructureActivityLocation(a, structType)))
      .filter(Boolean)
  );
  const allExistingKeys = new Set(
    allActivities
      .filter(a => matchesStructureActivity(a, structType))
      .map(a => normalizeLocationKey(getStructureActivityLocation(a, structType)))
      .filter(Boolean)
  );

  const defaultBase =
    structType === 'pipe' ? 'RCP Pipe' :
    structType === 'box' ? 'Box Culvert' :
    structType === 'slab' ? 'Slab Culvert' :
    'Bridge';

  const trimmedPreset = cleanLocationLabel(basePreset);
  if (trimmedPreset && !existingKeys.has(normalizeLocationKey(trimmedPreset)) && !allExistingKeys.has(normalizeLocationKey(trimmedPreset))) {
    return trimmedPreset;
  }

  let idx = 1;
  while (idx < 10000) {
    const candidate = trimmedPreset
      ? `${trimmedPreset} #${idx}`
      : `${defaultBase} #${idx}`;
    const key = normalizeLocationKey(candidate);
    if (!existingKeys.has(key) && !allExistingKeys.has(key)) {
      return candidate;
    }
    idx++;
  }
  return `${defaultBase} ${Date.now()}`;
}

export function replaceAllCaseInsensitive(text: string, search: string, replacement: string): string {
  if (!text || !search) return text;
  const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(escaped, 'gi'), () => replacement);
}

export function getPreviousRecordForLocation(
  allActivities: DailyActivityRecord[],
  structType: SubTableKey,
  location: string,
  currentDate: string
): DailyActivityRecord | undefined {
  const normLoc = normalizeLocationKey(location);
  if (!normLoc) return undefined;

  const matching = allActivities.filter(a => {
    if (a.date >= currentDate) return false;
    if (!matchesStructureActivity(a, structType)) return false;
    return normalizeLocationKey(getStructureActivityLocation(a, structType)) === normLoc;
  });

  matching.sort((a, b) => b.date.localeCompare(a.date));
  return matching[0];
}

export function syncFutureDates(
  structType: SubTableKey,
  location: string,
  fromDate: string,
  allActs: DailyActivityRecord[],
  projectDefaultWeights?: number[],
  stationOverrideWeights?: number[]
) {
  const normLoc = normalizeLocationKey(location);
  if (!normLoc) return;

  const futureIndices: number[] = [];
  for (let i = 0; i < allActs.length; i++) {
    const a = allActs[i];
    if (a.date <= fromDate) continue;
    if (
      matchesStructureActivity(a, structType) &&
      normalizeLocationKey(getStructureActivityLocation(a, structType)) === normLoc
    ) {
      futureIndices.push(i);
    }
  }

  futureIndices.sort((i1, i2) => allActs[i1].date.localeCompare(allActs[i2].date));

  for (const idx of futureIndices) {
    const curr = allActs[idx];
    const prior = getPreviousRecordForLocation(allActs, structType, location, curr.date);
    const effectiveWeights = resolveStructureWeightsPct(
      structType,
      stationOverrideWeights ?? curr.stageWeights,
      projectDefaultWeights
    );
    if (stationOverrideWeights) {
      curr.stageWeights = [...effectiveWeights];
    }

    if (structType === 'pipe') {
      const stages = getStructureStageValues('pipe', curr, 0);
      const m = computeStructureStageMetrics('pipe', stages, curr.pipePreviousPct ?? 0, prior, effectiveWeights);
      curr.pipePreviousPct = m.previousPct;
      curr.pipeDailyProgressPct = m.dailyProgressPct;
      curr.pipeToDatePct = m.toDatePct;
      curr.structureToDateNo = m.toDateNo;
      curr.quantityExecuted = m.dailyExecutedNo;
      curr.metricKm = m.dailyExecutedNo;
    } else if (structType === 'box') {
      const stages = getStructureStageValues('box', curr, 0);
      const m = computeStructureStageMetrics('box', stages, curr.pipePreviousPct ?? 0, prior, effectiveWeights);
      curr.pipePreviousPct = m.previousPct;
      curr.pipeDailyProgressPct = m.dailyProgressPct;
      curr.pipeToDatePct = m.toDatePct;
      curr.structureToDateNo = m.toDateNo;
      curr.quantityExecuted = m.dailyExecutedNo;
      curr.metricKm = m.dailyExecutedNo;
    } else if (structType === 'slab') {
      const stages = getStructureStageValues('slab', curr, 0);
      const m = computeStructureStageMetrics('slab', stages, curr.pipePreviousPct ?? 0, prior, effectiveWeights);
      curr.pipePreviousPct = m.previousPct;
      curr.pipeDailyProgressPct = m.dailyProgressPct;
      curr.pipeToDatePct = m.toDatePct;
      curr.structureToDateNo = m.toDateNo;
      curr.quantityExecuted = m.dailyExecutedNo;
      curr.metricKm = m.dailyExecutedNo;
    } else if (structType === 'bridge') {
      const stages = getStructureStageValues('bridge', curr, 0);
      const m = computeStructureStageMetrics('bridge', stages, curr.bridgePrevious ?? 0, prior, effectiveWeights);
      curr.bridgePrevious = m.previousPct;
      curr.bridgeDailyProgress = m.dailyProgressPct;
      curr.bridgeToDate = m.toDatePct;
      curr.structureToDateNo = m.toDateNo;
      curr.quantityExecuted = m.dailyExecutedNo;
      curr.metricKm = m.dailyExecutedNo;
    }
  }
}

export interface IncompleteStructureStationInfo {
  location: string;
  toDatePct: number;
  stageValues: number[];
  incompleteStages: Array<{ label: string; index: number; pct: number }>;
  latestRecord: DailyActivityRecord;
  existsOnTargetDate: boolean;
}

export function getIncompleteStructureStations(
  allActivities: DailyActivityRecord[],
  structType: SubTableKey,
  targetDate: string,
  projectDefaultWeights?: number[]
): IncompleteStructureStationInfo[] {
  const byLocation = new Map<string, DailyActivityRecord[]>();
  for (const act of allActivities) {
    if (targetDate && act.date > targetDate) continue;
    if (!matchesStructureActivity(act, structType)) continue;
    const label = cleanLocationLabel(getStructureActivityLocation(act, structType));
    const key = normalizeLocationKey(label);
    if (!key) continue;
    const list = byLocation.get(key);
    if (list) list.push(act);
    else byLocation.set(key, [act]);
  }

  const labels = STRUCTURE_STAGE_LABELS[structType];
  const results: IncompleteStructureStationInfo[] = [];

  for (const [, records] of byLocation.entries()) {
    records.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const tA = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
      const tB = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
      return tB - tA;
    });

    const latestRecord = records[0];
    const location = cleanLocationLabel(getStructureActivityLocation(latestRecord, structType));
    const existsOnTargetDate = Boolean(targetDate && records.some(r => r.date === targetDate));
    const prior = getPreviousRecordForLocation(allActivities, structType, location, latestRecord.date);
    const weights = resolveStructureWeightsPct(
      structType,
      latestRecord.stageWeights ?? prior?.stageWeights,
      projectDefaultWeights
    );

    let stageValues: number[];
    let toDatePct = 0;
    let isComplete = false;

    if (hasExplicitStageFields(structType, latestRecord)) {
      stageValues = getStructureStageValues(structType, latestRecord, 0).map(v =>
        Math.min(100, Math.max(0, Number(v) || 0))
      );
      const prevFallback =
        structType === 'bridge' ? (latestRecord.bridgePrevious ?? 0) : (latestRecord.pipePreviousPct ?? 0);
      const metrics = computeStructureStageMetrics(structType, stageValues, prevFallback, prior, weights);
      toDatePct = metrics.toDatePct;
      isComplete = metrics.isComplete || toDatePct >= 100;
    } else {
      const fallbackPct =
        structType === 'bridge'
          ? Number(latestRecord.bridgeToDate ?? ((latestRecord.structureToDateNo ?? 0) * 100))
          : Number(latestRecord.pipeToDatePct ?? ((latestRecord.structureToDateNo ?? 0) * 100));
      toDatePct = Math.min(100, Math.max(0, Number.isFinite(fallbackPct) ? fallbackPct : 0));
      isComplete = toDatePct >= 100 || Boolean(latestRecord.isComplete) || latestRecord.status === 'Completed';
      stageValues = Array(labels.length).fill(isComplete ? 100 : 0);
    }

    if (isComplete) continue;

    const incompleteStages = labels
      .map((label, index) => ({ label, index, pct: stageValues[index] ?? 0 }))
      .filter(st => st.pct < 100);

    if (incompleteStages.length === 0) continue;

    results.push({
      location,
      toDatePct,
      stageValues,
      incompleteStages,
      latestRecord,
      existsOnTargetDate
    });
  }

  return results;
}

export interface SpecialStructuresStandaloneTablesProps {
  project: Project;
  onUpdateProject?: (updatedProject: Partial<Project>, actionDesc: string) => void;
  selectedDate: string;
  activities: DailyActivityRecord[];
  currentActivities: DailyActivityRecord[];
  sections: WorkRegisterSectionDef[];
  isReadonly?: boolean;
  isBulkEditMode?: boolean;
  selectedRowIds: string[];
  handleToggleSelectRow: (id: string) => void;
  handleCellUpdate: (id: string, field: keyof DailyActivityRecord, value: any) => void;
  handleDeleteRow: (id: string) => void;
  handleAddRowAt: (secId: string) => void;
  handleDeleteSection: (secId: string) => void;
  handleClearSectionEntries: (secId: string) => void;
  setEditingActivity: (act: DailyActivityRecord) => void;
  setIsResourceModalOpen: (open: boolean) => void;
  triggerDebouncedSave: (updated: DailyActivityRecord[], desc: string) => void;
  workRegisterActivityFilter: string;
  workRegisterStatusFilter: string;
  searchQuery: string;
  showActiveOnly: boolean;
  hiddenStructureViews: { pipe: boolean; box: boolean; slab: boolean; bridge: boolean };
  toggleStructureVisibility: (type: 'pipe' | 'box' | 'slab' | 'bridge') => void;
  toggleAllStructuresVisibility: (hideAll: boolean) => void;
}

interface InlineStructureLocationInputProps {
  value: string;
  placeholder: string;
  disabled?: boolean;
  className?: string;
  onCommit: (nextValue: string) => boolean;
}

const InlineStructureLocationInput: React.FC<InlineStructureLocationInputProps> = ({
  value,
  placeholder,
  disabled = false,
  className = '',
  onCommit
}) => {
  const [draft, setDraft] = useState(value);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setDraft(value);
    setHasError(false);
  }, [value]);

  const commit = () => {
    if (disabled) return;
    const cleaned = cleanLocationLabel(draft);
    if (cleaned === cleanLocationLabel(value)) {
      setDraft(value);
      setHasError(false);
      return;
    }
    const ok = onCommit(cleaned);
    if (ok) {
      setDraft(cleaned);
      setHasError(false);
    } else {
      setHasError(true);
      setDraft(value);
      setTimeout(() => setHasError(false), 1800);
    }
  };

  return (
    <input
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      title="Edit station/location (Enter or click outside to save; must be unique)"
      onChange={e => {
        setDraft(e.target.value);
        if (hasError) setHasError(false);
      }}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          setHasError(false);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={`${className} ${hasError ? 'ring-2 ring-rose-500 bg-rose-50 dark:bg-rose-950/40 rounded' : ''}`}
    />
  );
};

export const SpecialStructuresStandaloneTables: React.FC<SpecialStructuresStandaloneTablesProps> = ({
  project,
  onUpdateProject,
  selectedDate,
  activities,
  currentActivities,
  sections,
  isReadonly = false,
  isBulkEditMode = false,
  selectedRowIds,
  handleToggleSelectRow,
  handleCellUpdate,
  handleDeleteRow,
  handleAddRowAt,
  handleDeleteSection,
  handleClearSectionEntries,
  setEditingActivity,
  setIsResourceModalOpen,
  triggerDebouncedSave,
  workRegisterActivityFilter,
  workRegisterStatusFilter,
  searchQuery,
  showActiveOnly,
  hiddenStructureViews,
  toggleStructureVisibility,
  toggleAllStructuresVisibility
}) => {
  const [validationNotice, setValidationNotice] = useState<{ type: 'warning' | 'success'; text: string } | null>(null);
  const [confirmPopulateKey, setConfirmPopulateKey] = useState<SubTableKey | null>(null);
  const [confirmSectionActionKey, setConfirmSectionActionKey] = useState<string | null>(null);

  const showNotice = useCallback((type: 'warning' | 'success', text: string) => {
    setValidationNotice({ type, text });
    setTimeout(() => {
      setValidationNotice(prev => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const [renamingStructKey, setRenamingStructKey] = useState<SubTableKey | null>(null);
  const [renameOldLoc, setRenameOldLoc] = useState<string>('');
  const [renameNewLoc, setRenameNewLoc] = useState<string>('');

  // Weightage configuration panels (per structure table default + per-station activity row)
  const [openWeightPanels, setOpenWeightPanels] = useState<Record<SubTableKey, boolean>>({
    pipe: false,
    box: false,
    slab: false,
    bridge: false
  });
  const [expandedStationWeightRowId, setExpandedStationWeightRowId] = useState<string | null>(null);
  const [draftStructureWeights, setDraftStructureWeights] = useState<Record<SubTableKey, number[]>>(() => ({
    pipe: resolveStructureWeightsPct('pipe', project.structureStageWeights?.pipe),
    box: resolveStructureWeightsPct('box', project.structureStageWeights?.box),
    slab: resolveStructureWeightsPct('slab', project.structureStageWeights?.slab),
    bridge: resolveStructureWeightsPct('bridge', project.structureStageWeights?.bridge)
  }));

  useEffect(() => {
    setDraftStructureWeights({
      pipe: resolveStructureWeightsPct('pipe', project.structureStageWeights?.pipe),
      box: resolveStructureWeightsPct('box', project.structureStageWeights?.box),
      slab: resolveStructureWeightsPct('slab', project.structureStageWeights?.slab),
      bridge: resolveStructureWeightsPct('bridge', project.structureStageWeights?.bridge)
    });
  }, [project.id, project.structureStageWeights]);

  // Column Width Management for Sub-tables
  const [subTableColWidths, setSubTableColWidths] = useState<Record<SubTableKey, Record<string, number>>>(() => {
    try {
      const stored = localStorage.getItem(`era_work_subtable_col_widths_${project.id}`);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {}
    return {
      pipe: Object.fromEntries(SUB_TABLE_COLS.pipe.map(c => [c.key, c.defaultWidth])),
      box: Object.fromEntries(SUB_TABLE_COLS.box.map(c => [c.key, c.defaultWidth])),
      slab: Object.fromEntries(SUB_TABLE_COLS.slab.map(c => [c.key, c.defaultWidth])),
      bridge: Object.fromEntries(SUB_TABLE_COLS.bridge.map(c => [c.key, c.defaultWidth]))
    };
  });
  const [resizingSubCol, setResizingSubCol] = useState<{ table: SubTableKey; col: string } | null>(null);
  const subResizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(`era_work_subtable_col_widths_${project.id}`, JSON.stringify(subTableColWidths));
    } catch {}
  }, [subTableColWidths, project.id]);

  useEffect(() => {
    return () => {
      subResizeCleanupRef.current?.();
    };
  }, []);

  const resetSubColWidth = useCallback((tableKey: SubTableKey, colKey: string) => {
    const def = SUB_TABLE_COLS[tableKey].find(c => c.key === colKey);
    const defaultW = def?.defaultWidth ?? 96;
    setSubTableColWidths(prev => ({
      ...prev,
      [tableKey]: { ...prev[tableKey], [colKey]: defaultW }
    }));
  }, []);

  const startSubColResize = useCallback((tableKey: SubTableKey, colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    subResizeCleanupRef.current?.();

    const startX = e.clientX;
    const def = SUB_TABLE_COLS[tableKey].find(c => c.key === colKey);
    const initialWidth = subTableColWidths[tableKey]?.[colKey] || def?.defaultWidth || 96;
    const minW = 52;
    const maxW = 460;

    setResizingSubCol({ table: tableKey, col: colKey });

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const clamped = Math.round(Math.min(maxW, Math.max(minW, initialWidth + deltaX)));
      setSubTableColWidths(prev => {
        if (prev[tableKey]?.[colKey] === clamped) return prev;
        return {
          ...prev,
          [tableKey]: { ...prev[tableKey], [colKey]: clamped }
        };
      });
    };

    const onMouseUp = () => {
      setResizingSubCol(null);
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      subResizeCleanupRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    subResizeCleanupRef.current = cleanup;
  }, [subTableColWidths]);

  const getSubTableTotalWidth = useCallback((tableKey: SubTableKey) => {
    const sum = SUB_TABLE_COLS[tableKey].reduce(
      (acc, col) => acc + (subTableColWidths[tableKey]?.[col.key] || col.defaultWidth),
      0
    );
    return sum + (isBulkEditMode ? 32 : 0) + (!isReadonly ? 56 : 0);
  }, [subTableColWidths, isBulkEditMode, isReadonly]);

  // Helper to match a DailyActivityRecord to a structure type (single source of truth)
  const matchesStructType = useCallback((a: DailyActivityRecord, structType: SubTableKey): boolean => {
    return matchesStructureActivity(a, structType);
  }, []);

  const getStructLocation = useCallback((a: DailyActivityRecord, structType: SubTableKey): string => {
    return getStructureActivityLocation(a, structType);
  }, []);

  const applyStructLocationToCopy = (copy: DailyActivityRecord, structType: SubTableKey, nextLoc: string) => {
    if (structType === 'pipe') copy.pipeLocation = nextLoc;
    else if (structType === 'box') copy.boxCulvertLocation = nextLoc;
    else if (structType === 'slab') copy.slabCulvertLocation = nextLoc;
    else copy.bridgeLocation = nextLoc;
    copy.startStationKm = nextLoc;
  };

  const recomputeStructRowMetrics = (
    allActs: DailyActivityRecord[],
    row: DailyActivityRecord,
    structType: SubTableKey
  ): DailyActivityRecord => {
    const loc = getStructLocation(row, structType);
    const prior = getPreviousRecordForLocation(allActs, structType, loc, row.date);
    const weights = resolveStructureWeightsPct(
      structType,
      row.stageWeights ?? prior?.stageWeights,
      project.structureStageWeights?.[structType]
    );
    const stages = getStructureStageValues(structType, row, 0);
    const prevFallback = structType === 'bridge' ? (row.bridgePrevious ?? 0) : (row.pipePreviousPct ?? 0);
    const m = computeStructureStageMetrics(structType, stages, prevFallback, prior, weights);
    const next: DailyActivityRecord = {
      ...row,
      stageWeights: weights,
      structureToDateNo: m.toDateNo,
      quantityExecuted: m.dailyExecutedNo,
      metricKm: m.dailyExecutedNo,
      unit: 'No.',
      updatedAt: new Date().toISOString()
    };
    if (structType === 'bridge') {
      next.bridgePrevious = m.previousPct;
      next.bridgeDailyProgress = m.dailyProgressPct;
      next.bridgeToDate = m.toDatePct;
    } else {
      next.pipePreviousPct = m.previousPct;
      next.pipeDailyProgressPct = m.dailyProgressPct;
      next.pipeToDatePct = m.toDatePct;
    }
    return next;
  };

  // Save project default weights and optionally apply to today's rows for that structure type
  const handleSaveDefaultWeights = (structType: SubTableKey, applyToTodayRows: boolean) => {
    const candidate = resolveStructureWeightsPct(structType, draftStructureWeights[structType]);
    const sum = candidate.reduce((a, b) => a + b, 0);
    if (sum <= 0) {
      showNotice('warning', 'At least one sub-activity weightage must be greater than 0%.');
      return;
    }

    const updatedDefaultMap = {
      ...(project.structureStageWeights || {}),
      [structType]: candidate
    };

    if (onUpdateProject) {
      onUpdateProject(
        { structureStageWeights: updatedDefaultMap },
        `Updated default sub-activity weightages for ${structType.toUpperCase()}`
      );
    }

    if (applyToTodayRows) {
      const touchedLocations: string[] = [];
      const updatedActs = activities.map(a => {
        if (a.date !== selectedDate || !matchesStructType(a, structType)) return a;
        const loc = getStructLocation(a, structType);
        if (loc) touchedLocations.push(loc);
        const prior = getPreviousRecordForLocation(activities, structType, loc, a.date);
        const stages = getStructureStageValues(structType, a, 0);
        const prevFallback = structType === 'bridge' ? (a.bridgePrevious ?? 0) : (a.pipePreviousPct ?? 0);
        const m = computeStructureStageMetrics(structType, stages, prevFallback, prior, candidate);
        const copy: DailyActivityRecord = {
          ...a,
          stageWeights: [...candidate],
          structureToDateNo: m.toDateNo,
          quantityExecuted: m.dailyExecutedNo,
          metricKm: m.dailyExecutedNo,
          unit: 'No.',
          updatedAt: new Date().toISOString()
        };
        if (structType === 'bridge') {
          copy.bridgePrevious = m.previousPct;
          copy.bridgeDailyProgress = m.dailyProgressPct;
          copy.bridgeToDate = m.toDatePct;
        } else {
          copy.pipePreviousPct = m.previousPct;
          copy.pipeDailyProgressPct = m.dailyProgressPct;
          copy.pipeToDatePct = m.toDatePct;
        }
        return copy;
      });

      touchedLocations.forEach(loc => {
        syncFutureDates(structType, loc, selectedDate, updatedActs, candidate, candidate);
      });
      triggerDebouncedSave(updatedActs, `Applied custom weightages to ${structType.toUpperCase()} activities`);
      showNotice('success', `Saved default weightages and recalculated today's ${structType.toUpperCase()} stations in No.`);
    } else {
      showNotice('success', `Saved default ${structType.toUpperCase()} sub-activity weightages.`);
    }
  };

  // Update per-station activity custom weights and immediately recalculate numeric & % metrics
  const handleUpdateStationWeights = (
    actId: string,
    structType: SubTableKey,
    nextWeights: number[]
  ) => {
    const valid = resolveStructureWeightsPct(
      structType,
      nextWeights,
      project.structureStageWeights?.[structType]
    );
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id !== actId) return a;
      const loc = getStructLocation(a, structType);
      targetLoc = loc;
      const prior = getPreviousRecordForLocation(activities, structType, loc, a.date);
      const stages = getStructureStageValues(structType, a, 0);
      const prevFallback = structType === 'bridge' ? (a.bridgePrevious ?? 0) : (a.pipePreviousPct ?? 0);
      const m = computeStructureStageMetrics(structType, stages, prevFallback, prior, valid);
      const copy: DailyActivityRecord = {
        ...a,
        stageWeights: [...valid],
        structureToDateNo: m.toDateNo,
        quantityExecuted: m.dailyExecutedNo,
        metricKm: m.dailyExecutedNo,
        unit: 'No.',
        updatedAt: new Date().toISOString()
      };
      if (structType === 'bridge') {
        copy.bridgePrevious = m.previousPct;
        copy.bridgeDailyProgress = m.dailyProgressPct;
        copy.bridgeToDate = m.toDatePct;
      } else {
        copy.pipePreviousPct = m.previousPct;
        copy.pipeDailyProgressPct = m.dailyProgressPct;
        copy.pipeToDatePct = m.toDatePct;
      }
      return copy;
    });
    if (targetLoc) {
      syncFutureDates(structType, targetLoc, selectedDate, updated, project.structureStageWeights?.[structType], valid);
    }
    triggerDebouncedSave(updated, `Updated custom sub-activity weightages for station ${targetLoc || actId}`);
  };

  // Section 14 Pipe States
  const [pipeFilterStage, setPipeFilterStage] = useState<string>('ALL');
  const [selectedPipeLocation, setSelectedPipeLocation] = useState<string>('');
  const [customPipeLocation, setCustomPipeLocation] = useState<string>('');
  const [selectedPipeStage, setSelectedPipeStage] = useState<PipeConstructionStage>('Excavation');
  const [selectedPipeStagePct, setSelectedPipeStagePct] = useState<number>(0);
  const [selectedPipeStageKm, setSelectedPipeStageKm] = useState<number>(0);
  const [selectedPipePreview, setSelectedPipePreview] = useState<{ weightPct: number; toDateNo: number; dailyNo: number }>({ weightPct: 20, toDateNo: 0, dailyNo: 0 });
  const [isPipeScrollEnabled, setIsPipeScrollEnabled] = useState<boolean>(true);
  const pipeTableScrollRef = useRef<HTMLDivElement | null>(null);
  const boxTableScrollRef = useRef<HTMLDivElement | null>(null);
  const slabTableScrollRef = useRef<HTMLDivElement | null>(null);
  const bridgeTableScrollRef = useRef<HTMLDivElement | null>(null);

  // Section 15 Box Culvert States
  const [boxFilterStage, setBoxFilterStage] = useState<string>('ALL');
  const [selectedBoxLocation, setSelectedBoxLocation] = useState<string>('');
  const [customBoxLocation, setCustomBoxLocation] = useState<string>('');
  const [selectedBoxStage, setSelectedBoxStage] = useState<BoxCulvertStage>('Excavation & Blinding');
  const [selectedBoxStagePct, setSelectedBoxStagePct] = useState<number>(0);
  const [selectedBoxStageKm, setSelectedBoxStageKm] = useState<number>(0);
  const [selectedBoxPreview, setSelectedBoxPreview] = useState<{ weightPct: number; toDateNo: number; dailyNo: number }>({ weightPct: 16.7, toDateNo: 0, dailyNo: 0 });

  // Section 16 Slab Culvert States
  const [slabFilterStage, setSlabFilterStage] = useState<string>('ALL');
  const [selectedSlabLocation, setSelectedSlabLocation] = useState<string>('');
  const [customSlabLocation, setCustomSlabLocation] = useState<string>('');
  const [selectedSlabStage, setSelectedSlabStage] = useState<SlabCulvertStage>('Excavation & Footing');
  const [selectedSlabStagePct, setSelectedSlabStagePct] = useState<number>(0);
  const [selectedSlabStageKm, setSelectedSlabStageKm] = useState<number>(0);
  const [selectedSlabPreview, setSelectedSlabPreview] = useState<{ weightPct: number; toDateNo: number; dailyNo: number }>({ weightPct: 16.7, toDateNo: 0, dailyNo: 0 });

  // Section 17 Bridge States
  const [bridgeFilterStage, setBridgeFilterStage] = useState<string>('ALL');
  const [selectedBridgeLocation, setSelectedBridgeLocation] = useState<string>('');
  const [customBridgeLocation, setCustomBridgeLocation] = useState<string>('');
  const [selectedBridgeStage, setSelectedBridgeStage] = useState<BridgeConstructionStage>('Foundation');
  const [selectedBridgeStagePct, setSelectedBridgeStagePct] = useState<number>(0);
  const [selectedBridgeStageKm, setSelectedBridgeStageKm] = useState<number>(0);
  const [selectedBridgePreview, setSelectedBridgePreview] = useState<{ weightPct: number; toDateNo: number; dailyNo: number }>({ weightPct: 16.7, toDateNo: 0, dailyNo: 0 });

  const incompletePipeStations = useMemo(
    () => getIncompleteStructureStations(activities, 'pipe', selectedDate, project.structureStageWeights?.pipe),
    [activities, selectedDate, project.structureStageWeights?.pipe]
  );
  const incompleteBoxStations = useMemo(
    () => getIncompleteStructureStations(activities, 'box', selectedDate, project.structureStageWeights?.box),
    [activities, selectedDate, project.structureStageWeights?.box]
  );
  const incompleteSlabStations = useMemo(
    () => getIncompleteStructureStations(activities, 'slab', selectedDate, project.structureStageWeights?.slab),
    [activities, selectedDate, project.structureStageWeights?.slab]
  );
  const incompleteBridgeStations = useMemo(
    () => getIncompleteStructureStations(activities, 'bridge', selectedDate, project.structureStageWeights?.bridge),
    [activities, selectedDate, project.structureStageWeights?.bridge]
  );

  // Keep selected location & stage pointed at active incomplete items (hide 100%-completed items)
  useEffect(() => {
    const match = incompletePipeStations.find(
      s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedPipeLocation)
    );
    const active = match || incompletePipeStations[0];
    if (!match) {
      setSelectedPipeLocation(active ? active.location : '');
    }
    if (!customPipeLocation.trim() && active && !active.incompleteStages.some(st => st.label === selectedPipeStage)) {
      setSelectedPipeStage(active.incompleteStages[0].label as PipeConstructionStage);
    }
  }, [incompletePipeStations, selectedPipeLocation, customPipeLocation, selectedPipeStage]);

  useEffect(() => {
    const match = incompleteBoxStations.find(
      s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedBoxLocation)
    );
    const active = match || incompleteBoxStations[0];
    if (!match) {
      setSelectedBoxLocation(active ? active.location : '');
    }
    if (!customBoxLocation.trim() && active && !active.incompleteStages.some(st => st.label === selectedBoxStage)) {
      setSelectedBoxStage(active.incompleteStages[0].label as BoxCulvertStage);
    }
  }, [incompleteBoxStations, selectedBoxLocation, customBoxLocation, selectedBoxStage]);

  useEffect(() => {
    const match = incompleteSlabStations.find(
      s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedSlabLocation)
    );
    const active = match || incompleteSlabStations[0];
    if (!match) {
      setSelectedSlabLocation(active ? active.location : '');
    }
    if (!customSlabLocation.trim() && active && !active.incompleteStages.some(st => st.label === selectedSlabStage)) {
      setSelectedSlabStage(active.incompleteStages[0].label as SlabCulvertStage);
    }
  }, [incompleteSlabStations, selectedSlabLocation, customSlabLocation, selectedSlabStage]);

  useEffect(() => {
    const match = incompleteBridgeStations.find(
      s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedBridgeLocation)
    );
    const active = match || incompleteBridgeStations[0];
    if (!match) {
      setSelectedBridgeLocation(active ? active.location : '');
    }
    if (!customBridgeLocation.trim() && active && !active.incompleteStages.some(st => st.label === selectedBridgeStage)) {
      setSelectedBridgeStage(active.incompleteStages[0].label as BridgeConstructionStage);
    }
  }, [incompleteBridgeStations, selectedBridgeLocation, customBridgeLocation, selectedBridgeStage]);

  // Reactive weighted calculations for Quick-Update toolbars
  useEffect(() => {
    const loc = cleanLocationLabel(customPipeLocation || selectedPipeLocation) || '200+313';
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'pipe', loc, selectedDate);
    const existing = activities.find(a => a.date === selectedDate && matchesStructType(a, 'pipe') && normalizeLocationKey(getStructLocation(a, 'pipe')) === normLoc);
    const weights = resolveStructureWeightsPct('pipe', existing?.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
    const curExc = selectedPipeStage === 'Excavation' ? selectedPipeStagePct : (existing?.pipeExcavationPct ?? prior?.pipeExcavationPct ?? 0);
    const curMas = selectedPipeStage === 'Masonry inlet/outlet' ? selectedPipeStagePct : (existing?.pipeMasonryPct ?? prior?.pipeMasonryPct ?? 0);
    const curPaw = selectedPipeStage === 'Paved Water way' ? selectedPipeStagePct : (existing?.pipePavedWaterwayPct ?? prior?.pipePavedWaterwayPct ?? 0);
    const curIns = selectedPipeStage === 'Pipe Installation' ? selectedPipeStagePct : (existing?.pipeInstallationPct ?? prior?.pipeInstallationPct ?? 0);
    const curBck = selectedPipeStage === 'Back fill' ? selectedPipeStagePct : (existing?.pipeBackfillPct ?? prior?.pipeBackfillPct ?? 0);
    const m = computeStructureStageMetrics('pipe', [curExc, curMas, curPaw, curIns, curBck], existing?.pipePreviousPct ?? 0, prior, weights);
    const stageIdx = Math.max(0, PIPE_CONSTRUCTION_STAGES.indexOf(selectedPipeStage));
    setSelectedPipeStageKm(m.dailyExecutedNo);
    setSelectedPipePreview({
      weightPct: Number(((m.normalizedWeights[stageIdx] ?? 0.2) * 100).toFixed(1)),
      toDateNo: m.toDateNo,
      dailyNo: m.dailyExecutedNo
    });
  }, [selectedPipeLocation, customPipeLocation, selectedPipeStage, selectedPipeStagePct, selectedDate, activities, project.structureStageWeights?.pipe, matchesStructType, getStructLocation]);

  useEffect(() => {
    const loc = cleanLocationLabel(customBoxLocation || selectedBoxLocation) || 'Box Culvert @ Km 195+600 (2x2m)';
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'box', loc, selectedDate);
    const existing = activities.find(a => a.date === selectedDate && matchesStructType(a, 'box') && normalizeLocationKey(getStructLocation(a, 'box')) === normLoc);
    const weights = resolveStructureWeightsPct('box', existing?.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
    const curExc = selectedBoxStage === 'Excavation & Blinding' ? selectedBoxStagePct : (existing?.boxExcavationPct ?? prior?.boxExcavationPct ?? 0);
    const curBtm = selectedBoxStage === 'Bottom Slab' ? selectedBoxStagePct : (existing?.boxBottomSlabPct ?? prior?.boxBottomSlabPct ?? 0);
    const curWll = selectedBoxStage === 'Walls & Stem' ? selectedBoxStagePct : (existing?.boxWallsPct ?? prior?.boxWallsPct ?? 0);
    const curTop = selectedBoxStage === 'Top Slab' ? selectedBoxStagePct : (existing?.boxTopSlabPct ?? prior?.boxTopSlabPct ?? 0);
    const curWng = selectedBoxStage === 'Wingwalls & Apron' ? selectedBoxStagePct : (existing?.boxWingwallsPct ?? prior?.boxWingwallsPct ?? 0);
    const curBck = selectedBoxStage === 'Backfill' ? selectedBoxStagePct : (existing?.boxBackfillPct ?? prior?.boxBackfillPct ?? 0);
    const m = computeStructureStageMetrics('box', [curExc, curBtm, curWll, curTop, curWng, curBck], existing?.pipePreviousPct ?? 0, prior, weights);
    const stageIdx = Math.max(0, BOX_CULVERT_STAGES.indexOf(selectedBoxStage));
    setSelectedBoxStageKm(m.dailyExecutedNo);
    setSelectedBoxPreview({
      weightPct: Number(((m.normalizedWeights[stageIdx] ?? (1 / 6)) * 100).toFixed(1)),
      toDateNo: m.toDateNo,
      dailyNo: m.dailyExecutedNo
    });
  }, [selectedBoxLocation, customBoxLocation, selectedBoxStage, selectedBoxStagePct, selectedDate, activities, project.structureStageWeights?.box, matchesStructType, getStructLocation]);

  useEffect(() => {
    const loc = cleanLocationLabel(customSlabLocation || selectedSlabLocation) || 'Slab Culvert @ Km 197+200 (Span 4m)';
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'slab', loc, selectedDate);
    const existing = activities.find(a => a.date === selectedDate && matchesStructType(a, 'slab') && normalizeLocationKey(getStructLocation(a, 'slab')) === normLoc);
    const weights = resolveStructureWeightsPct('slab', existing?.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
    const curExc = selectedSlabStage === 'Excavation & Footing' ? selectedSlabStagePct : (existing?.slabExcavationPct ?? prior?.slabExcavationPct ?? 0);
    const curAbt = selectedSlabStage === 'Abutment Walls' ? selectedSlabStagePct : (existing?.slabAbutmentPct ?? prior?.slabAbutmentPct ?? 0);
    const curDck = selectedSlabStage === 'RC Deck Slab' ? selectedSlabStagePct : (existing?.slabDeckPct ?? prior?.slabDeckPct ?? 0);
    const curWng = selectedSlabStage === 'Wingwalls & Parapet' ? selectedSlabStagePct : (existing?.slabWingwallsPct ?? prior?.slabWingwallsPct ?? 0);
    const curPtc = selectedSlabStage === 'Bed Pitching' ? selectedSlabStagePct : (existing?.slabPitchingPct ?? prior?.slabPitchingPct ?? 0);
    const curBck = selectedSlabStage === 'Backfill' ? selectedSlabStagePct : (existing?.slabBackfillPct ?? prior?.slabBackfillPct ?? 0);
    const m = computeStructureStageMetrics('slab', [curExc, curAbt, curDck, curWng, curPtc, curBck], existing?.pipePreviousPct ?? 0, prior, weights);
    const stageIdx = Math.max(0, SLAB_CULVERT_STAGES.indexOf(selectedSlabStage));
    setSelectedSlabStageKm(m.dailyExecutedNo);
    setSelectedSlabPreview({
      weightPct: Number(((m.normalizedWeights[stageIdx] ?? (1 / 6)) * 100).toFixed(1)),
      toDateNo: m.toDateNo,
      dailyNo: m.dailyExecutedNo
    });
  }, [selectedSlabLocation, customSlabLocation, selectedSlabStage, selectedSlabStagePct, selectedDate, activities, project.structureStageWeights?.slab, matchesStructType, getStructLocation]);

  useEffect(() => {
    const loc = cleanLocationLabel(customBridgeLocation || selectedBridgeLocation) || 'Dermi River Bridge (Km 196+400, 3-Span)';
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'bridge', loc, selectedDate);
    const existing = activities.find(a => a.date === selectedDate && matchesStructType(a, 'bridge') && normalizeLocationKey(getStructLocation(a, 'bridge')) === normLoc);
    const weights = resolveStructureWeightsPct('bridge', existing?.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
    const curFnd = selectedBridgeStage === 'Foundation' ? selectedBridgeStagePct : (existing?.bridgeFoundationPct ?? prior?.bridgeFoundationPct ?? 0);
    const curAbt = selectedBridgeStage === 'Abutment' ? selectedBridgeStagePct : (existing?.bridgeAbutmentPct ?? prior?.bridgeAbutmentPct ?? 0);
    const curPer = selectedBridgeStage === 'Pier' ? selectedBridgeStagePct : (existing?.bridgePierPct ?? prior?.bridgePierPct ?? 0);
    const curGdr = selectedBridgeStage === 'Box girder / T-girder' ? selectedBridgeStagePct : (existing?.bridgeGirderPct ?? prior?.bridgeGirderPct ?? 0);
    const curSlb = selectedBridgeStage === 'Slab' ? selectedBridgeStagePct : (existing?.bridgeSlabPct ?? prior?.bridgeSlabPct ?? 0);
    const curApp = selectedBridgeStage === 'Approach & Bearings' ? selectedBridgeStagePct : (existing?.bridgeApproachPct ?? prior?.bridgeApproachPct ?? 0);
    const m = computeStructureStageMetrics('bridge', [curFnd, curAbt, curPer, curGdr, curSlb, curApp], existing?.bridgePrevious ?? 0, prior, weights);
    const stageIdx = Math.max(0, BRIDGE_CONSTRUCTION_STAGES.indexOf(selectedBridgeStage));
    setSelectedBridgeStageKm(m.dailyExecutedNo);
    setSelectedBridgePreview({
      weightPct: Number(((m.normalizedWeights[stageIdx] ?? (1 / 6)) * 100).toFixed(1)),
      toDateNo: m.toDateNo,
      dailyNo: m.dailyExecutedNo
    });
  }, [selectedBridgeLocation, customBridgeLocation, selectedBridgeStage, selectedBridgeStagePct, selectedDate, activities, project.structureStageWeights?.bridge, matchesStructType, getStructLocation]);

  // Apply Pipe Stage Update using station/project weightages summing to 1.0000 No. when all stages = 100%
  const handleApplyPipeStageUpdate = () => {
    const loc = cleanLocationLabel(customPipeLocation || selectedPipeLocation);
    if (!loc) {
      showNotice('warning', 'Please select or enter a valid Pipe Location / Station before recording stage progress.');
      return;
    }
    if (!selectedPipeStage) {
      showNotice('warning', 'Please select a valid Construction Stage.');
      return;
    }
    if (selectedPipeStagePct < 0 || selectedPipeStagePct > 100 || isNaN(selectedPipeStagePct)) {
      showNotice('warning', 'Progress percentage must be between 0% and 100%.');
      return;
    }
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'pipe', loc, selectedDate);
    const existingIdx = activities.findIndex(a =>
      a.date === selectedDate && matchesStructType(a, 'pipe') && normalizeLocationKey(getStructLocation(a, 'pipe')) === normLoc
    );
    const updatedList = [...activities];

    if (existingIdx !== -1) {
      const existing = { ...updatedList[existingIdx] };
      const weights = resolveStructureWeightsPct('pipe', existing.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
      existing.pipeSelectedStage = selectedPipeStage;
      if (selectedPipeStage === 'Excavation') existing.pipeExcavationPct = selectedPipeStagePct;
      if (selectedPipeStage === 'Masonry inlet/outlet') existing.pipeMasonryPct = selectedPipeStagePct;
      if (selectedPipeStage === 'Paved Water way') existing.pipePavedWaterwayPct = selectedPipeStagePct;
      if (selectedPipeStage === 'Pipe Installation') existing.pipeInstallationPct = selectedPipeStagePct;
      if (selectedPipeStage === 'Back fill') existing.pipeBackfillPct = selectedPipeStagePct;

      const exc = existing.pipeExcavationPct ?? 0;
      const mas = existing.pipeMasonryPct ?? 0;
      const paw = existing.pipePavedWaterwayPct ?? 0;
      const ins = existing.pipeInstallationPct ?? 0;
      const bck = existing.pipeBackfillPct ?? 0;

      const m = computeStructureStageMetrics('pipe', [exc, mas, paw, ins, bck], existing.pipePreviousPct ?? 0, prior, weights);
      existing.stageWeights = weights;
      existing.structureToDateNo = m.toDateNo;
      existing.pipePreviousPct = m.previousPct;
      existing.pipeDailyProgressPct = m.dailyProgressPct;
      existing.pipeToDatePct = m.toDatePct;
      existing.quantityExecuted = m.dailyExecutedNo;
      existing.metricKm = m.dailyExecutedNo;
      existing.unit = 'No.';
      existing.updatedAt = new Date().toISOString();
      updatedList[existingIdx] = existing;
    } else {
      const weights = resolveStructureWeightsPct('pipe', prior?.stageWeights, project.structureStageWeights?.pipe);
      const prevExc = prior?.pipeExcavationPct ?? 0;
      const prevMas = prior?.pipeMasonryPct ?? 0;
      const prevPaw = prior?.pipePavedWaterwayPct ?? 0;
      const prevIns = prior?.pipeInstallationPct ?? 0;
      const prevBck = prior?.pipeBackfillPct ?? 0;

      const newExc = selectedPipeStage === 'Excavation' ? selectedPipeStagePct : prevExc;
      const newMas = selectedPipeStage === 'Masonry inlet/outlet' ? selectedPipeStagePct : prevMas;
      const newPaw = selectedPipeStage === 'Paved Water way' ? selectedPipeStagePct : prevPaw;
      const newIns = selectedPipeStage === 'Pipe Installation' ? selectedPipeStagePct : prevIns;
      const newBck = selectedPipeStage === 'Back fill' ? selectedPipeStagePct : prevBck;

      const m = computeStructureStageMetrics('pipe', [newExc, newMas, newPaw, newIns, newBck], 0, prior, weights);

      const newAct: DailyActivityRecord = {
        id: 'act_pipe_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        date: selectedDate,
        activityType: '14',
        activityName: 'RCP Pipe Construction',
        description: `RCP Culvert at Stn ${loc} - ${selectedPipeStage}`,
        startStationKm: loc,
        pipeLocation: loc,
        pipeSelectedStage: selectedPipeStage,
        pipeExcavationPct: newExc,
        pipeMasonryPct: newMas,
        pipePavedWaterwayPct: newPaw,
        pipeInstallationPct: newIns,
        pipeBackfillPct: newBck,
        pipePreviousPct: m.previousPct,
        pipeDailyProgressPct: m.dailyProgressPct,
        pipeToDatePct: m.toDatePct,
        stageWeights: weights,
        structureToDateNo: m.toDateNo,
        side: 'BHS',
        unit: 'No.',
        metricKm: m.dailyExecutedNo,
        quantityExecuted: m.dailyExecutedNo,
        qcStatus: 'Approved',
        status: m.isComplete ? 'Completed' : 'In Progress',
        weatherCondition: 'Sunny',
        workingHours: 8.0,
        createdAt: new Date().toISOString()
      };
      updatedList.push(newAct);
    }
    syncFutureDates('pipe', loc, selectedDate, updatedList, project.structureStageWeights?.pipe);
    triggerDebouncedSave(updatedList, `Updated ${selectedPipeStage} at Stn ${loc}`);
  };

  const handleUpdatePipeStageCell = (actId: string, stageField: keyof DailyActivityRecord, value: number) => {
    const clampedVal = Math.min(100, Math.max(0, value));
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, [stageField]: clampedVal, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.pipeLocation || copy.startStationKm || '200+313';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'pipe', loc, copy.date);
        const weights = resolveStructureWeightsPct('pipe', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
        const exc = stageField === 'pipeExcavationPct' ? clampedVal : (copy.pipeExcavationPct ?? 0);
        const mas = stageField === 'pipeMasonryPct' ? clampedVal : (copy.pipeMasonryPct ?? 0);
        const paw = stageField === 'pipePavedWaterwayPct' ? clampedVal : (copy.pipePavedWaterwayPct ?? 0);
        const ins = stageField === 'pipeInstallationPct' ? clampedVal : (copy.pipeInstallationPct ?? 0);
        const bck = stageField === 'pipeBackfillPct' ? clampedVal : (copy.pipeBackfillPct ?? 0);

        const m = computeStructureStageMetrics('pipe', [exc, mas, paw, ins, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipePreviousPct = m.previousPct;
        copy.pipeDailyProgressPct = m.dailyProgressPct;
        copy.pipeToDatePct = m.toDatePct;
        copy.quantityExecuted = m.dailyExecutedNo;
        copy.metricKm = m.dailyExecutedNo;
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('pipe', targetLoc, selectedDate, updated, project.structureStageWeights?.pipe);
    }
    triggerDebouncedSave(updated, 'Updated Pipe Culvert stage progress');
  };

  const handleUpdatePipeProgressFields = (actId: string, field: 'previous' | 'daily' | 'executed', val: number) => {
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.pipeLocation || copy.startStationKm || '200+313';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'pipe', loc, copy.date);
        const weights = resolveStructureWeightsPct('pipe', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
        const exc = copy.pipeExcavationPct ?? 0;
        const mas = copy.pipeMasonryPct ?? 0;
        const paw = copy.pipePavedWaterwayPct ?? 0;
        const ins = copy.pipeInstallationPct ?? 0;
        const bck = copy.pipeBackfillPct ?? 0;
        const m = computeStructureStageMetrics('pipe', [exc, mas, paw, ins, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipeToDatePct = m.toDatePct;

        if (field === 'previous') {
          const newPrev = Math.min(100, Math.max(0, val));
          copy.pipePreviousPct = newPrev;
          copy.pipeDailyProgressPct = Math.max(0, Number((m.toDatePct - newPrev).toFixed(2)));
          const newPrevNo = newPrev / 100;
          const newExec = Math.max(0, Number((m.toDateNo - newPrevNo).toFixed(4)));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
        } else if (field === 'daily') {
          const newDaily = Math.min(100, Math.max(0, val));
          copy.pipeDailyProgressPct = newDaily;
          const newExec = Number((newDaily / 100).toFixed(4));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        } else if (field === 'executed') {
          const newExec = Math.max(0, Math.min(1, Number(val.toFixed(4))));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          const newDaily = Math.min(100, Number((newExec * 100).toFixed(2)));
          copy.pipeDailyProgressPct = newDaily;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        }
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('pipe', targetLoc, selectedDate, updated, project.structureStageWeights?.pipe);
    }
    triggerDebouncedSave(updated, `Updated Pipe Culvert ${field} progress`);
  };

  const handlePopulateStandardPipes = () => {
    const uniquePresets = dedupeLocations(PRESET_PIPE_LOCATIONS);
    if (uniquePresets.length === 0) {
      showNotice('warning', 'No preset pipe culvert locations configured. Use "Add Location" to add a unique station.');
      return;
    }
    const existingKeys = new Set(
      activities
        .filter(a => a.date === selectedDate && matchesStructType(a, 'pipe'))
        .map(a => normalizeLocationKey(getStructLocation(a, 'pipe')))
    );
    const weights = resolveStructureWeightsPct('pipe', undefined, project.structureStageWeights?.pipe);
    const newActs: DailyActivityRecord[] = uniquePresets
      .filter(loc => !existingKeys.has(normalizeLocationKey(loc)))
      .map((loc, idx) => {
        const prior = getPreviousRecordForLocation(activities, 'pipe', loc, selectedDate);
        const m = computeStructureStageMetrics('pipe', [0, 0, 0, 0, 0], 0, prior, weights);
        return {
          id: 'act_pipe_era_' + Date.now() + '_' + idx,
          date: selectedDate,
          activityType: '14',
          activityName: 'RCP Pipe Construction',
          description: `RCP Culvert at Stn ${loc} - Excavation`,
          startStationKm: loc,
          pipeLocation: loc,
          pipeSelectedStage: 'Excavation',
          pipeExcavationPct: 0,
          pipeMasonryPct: 0,
          pipePavedWaterwayPct: 0,
          pipeInstallationPct: 0,
          pipeBackfillPct: 0,
          pipePreviousPct: m.previousPct,
          pipeDailyProgressPct: m.dailyProgressPct,
          pipeToDatePct: m.toDatePct,
          stageWeights: weights,
          structureToDateNo: m.toDateNo,
          metricKm: m.dailyExecutedNo,
          quantityExecuted: m.dailyExecutedNo,
          side: 'BHS',
          unit: 'No.',
          qcStatus: 'Approved',
          status: m.isComplete ? 'Completed' : 'Draft',
          weatherCondition: 'Sunny',
          workingHours: 8.0,
          createdAt: new Date().toISOString()
        };
      });
    if (newActs.length === 0) {
      showNotice('warning', 'All standard pipe culvert locations already exist for today.');
      return;
    }
    triggerDebouncedSave([...activities, ...newActs], 'Populated standard ERA pipe culverts');
    showNotice('success', `Added ${newActs.length} unique standard pipe culvert locations for today.`);
  };

  // Box Culvert Handlers: Custom/default weightages summing to 1.0000 No. when complete
  const handleApplyBoxStageUpdate = () => {
    const loc = cleanLocationLabel(customBoxLocation || selectedBoxLocation);
    if (!loc) {
      showNotice('warning', 'Please select or enter a valid Box Culvert Location before recording stage progress.');
      return;
    }
    if (!selectedBoxStage) {
      showNotice('warning', 'Please select a valid Box Culvert Construction Stage.');
      return;
    }
    if (selectedBoxStagePct < 0 || selectedBoxStagePct > 100 || isNaN(selectedBoxStagePct)) {
      showNotice('warning', 'Progress percentage must be between 0% and 100%.');
      return;
    }
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'box', loc, selectedDate);
    const existingIdx = activities.findIndex(a =>
      a.date === selectedDate && matchesStructType(a, 'box') && normalizeLocationKey(getStructLocation(a, 'box')) === normLoc
    );
    const updatedList = [...activities];

    if (existingIdx !== -1) {
      const existing = { ...updatedList[existingIdx] };
      const weights = resolveStructureWeightsPct('box', existing.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
      existing.boxCulvertSelectedStage = selectedBoxStage;
      if (selectedBoxStage === 'Excavation & Blinding') existing.boxExcavationPct = selectedBoxStagePct;
      if (selectedBoxStage === 'Bottom Slab') existing.boxBottomSlabPct = selectedBoxStagePct;
      if (selectedBoxStage === 'Walls & Stem') existing.boxWallsPct = selectedBoxStagePct;
      if (selectedBoxStage === 'Top Slab') existing.boxTopSlabPct = selectedBoxStagePct;
      if (selectedBoxStage === 'Wingwalls & Apron') existing.boxWingwallsPct = selectedBoxStagePct;
      if (selectedBoxStage === 'Backfill') existing.boxBackfillPct = selectedBoxStagePct;

      const exc = existing.boxExcavationPct ?? 0;
      const btm = existing.boxBottomSlabPct ?? 0;
      const wll = existing.boxWallsPct ?? 0;
      const top = existing.boxTopSlabPct ?? 0;
      const wng = existing.boxWingwallsPct ?? 0;
      const bck = existing.boxBackfillPct ?? 0;

      const m = computeStructureStageMetrics('box', [exc, btm, wll, top, wng, bck], existing.pipePreviousPct ?? 0, prior, weights);
      existing.stageWeights = weights;
      existing.structureToDateNo = m.toDateNo;
      existing.pipePreviousPct = m.previousPct;
      existing.pipeDailyProgressPct = m.dailyProgressPct;
      existing.pipeToDatePct = m.toDatePct;
      existing.quantityExecuted = m.dailyExecutedNo;
      existing.metricKm = m.dailyExecutedNo;
      existing.unit = 'No.';
      existing.updatedAt = new Date().toISOString();
      updatedList[existingIdx] = existing;
    } else {
      const weights = resolveStructureWeightsPct('box', prior?.stageWeights, project.structureStageWeights?.box);
      const prevExc = prior?.boxExcavationPct ?? 0;
      const prevBtm = prior?.boxBottomSlabPct ?? 0;
      const prevWll = prior?.boxWallsPct ?? 0;
      const prevTop = prior?.boxTopSlabPct ?? 0;
      const prevWng = prior?.boxWingwallsPct ?? 0;
      const prevBck = prior?.boxBackfillPct ?? 0;

      const newExc = selectedBoxStage === 'Excavation & Blinding' ? selectedBoxStagePct : prevExc;
      const newBtm = selectedBoxStage === 'Bottom Slab' ? selectedBoxStagePct : prevBtm;
      const newWll = selectedBoxStage === 'Walls & Stem' ? selectedBoxStagePct : prevWll;
      const newTop = selectedBoxStage === 'Top Slab' ? selectedBoxStagePct : prevTop;
      const newWng = selectedBoxStage === 'Wingwalls & Apron' ? selectedBoxStagePct : prevWng;
      const newBck = selectedBoxStage === 'Backfill' ? selectedBoxStagePct : prevBck;

      const m = computeStructureStageMetrics('box', [newExc, newBtm, newWll, newTop, newWng, newBck], 0, prior, weights);

      const newAct: DailyActivityRecord = {
        id: 'act_box_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        date: selectedDate,
        activityType: '15',
        activityName: 'Box Culvert Construction',
        description: `Box Culvert at ${loc} - ${selectedBoxStage}`,
        startStationKm: loc,
        boxCulvertLocation: loc,
        boxCulvertSelectedStage: selectedBoxStage,
        boxExcavationPct: newExc,
        boxBottomSlabPct: newBtm,
        boxWallsPct: newWll,
        boxTopSlabPct: newTop,
        boxWingwallsPct: newWng,
        boxBackfillPct: newBck,
        pipePreviousPct: m.previousPct,
        pipeDailyProgressPct: m.dailyProgressPct,
        pipeToDatePct: m.toDatePct,
        stageWeights: weights,
        structureToDateNo: m.toDateNo,
        side: 'BHS',
        unit: 'No.',
        metricKm: m.dailyExecutedNo,
        quantityExecuted: m.dailyExecutedNo,
        qcStatus: 'Approved',
        status: m.isComplete ? 'Completed' : 'In Progress',
        weatherCondition: 'Sunny',
        workingHours: 8.0,
        createdAt: new Date().toISOString()
      };
      updatedList.push(newAct);
    }
    syncFutureDates('box', loc, selectedDate, updatedList, project.structureStageWeights?.box);
    triggerDebouncedSave(updatedList, `Updated Box Culvert ${selectedBoxStage} at ${loc}`);
  };

  const handleUpdateBoxStageCell = (actId: string, stageField: keyof DailyActivityRecord, value: number) => {
    const clampedVal = Math.min(100, Math.max(0, value));
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, [stageField]: clampedVal, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.boxCulvertLocation || copy.startStationKm || 'Km 195+600';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'box', loc, copy.date);
        const weights = resolveStructureWeightsPct('box', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
        const exc = stageField === 'boxExcavationPct' ? clampedVal : (copy.boxExcavationPct ?? 0);
        const btm = stageField === 'boxBottomSlabPct' ? clampedVal : (copy.boxBottomSlabPct ?? 0);
        const wll = stageField === 'boxWallsPct' ? clampedVal : (copy.boxWallsPct ?? 0);
        const top = stageField === 'boxTopSlabPct' ? clampedVal : (copy.boxTopSlabPct ?? 0);
        const wng = stageField === 'boxWingwallsPct' ? clampedVal : (copy.boxWingwallsPct ?? 0);
        const bck = stageField === 'boxBackfillPct' ? clampedVal : (copy.boxBackfillPct ?? 0);

        const m = computeStructureStageMetrics('box', [exc, btm, wll, top, wng, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipePreviousPct = m.previousPct;
        copy.pipeDailyProgressPct = m.dailyProgressPct;
        copy.pipeToDatePct = m.toDatePct;
        copy.quantityExecuted = m.dailyExecutedNo;
        copy.metricKm = m.dailyExecutedNo;
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('box', targetLoc, selectedDate, updated, project.structureStageWeights?.box);
    }
    triggerDebouncedSave(updated, 'Updated Box Culvert stage progress');
  };

  const handleUpdateBoxProgressFields = (actId: string, field: 'previous' | 'daily' | 'executed', val: number) => {
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.boxCulvertLocation || copy.startStationKm || 'Box Culvert';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'box', loc, copy.date);
        const weights = resolveStructureWeightsPct('box', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
        const exc = copy.boxExcavationPct ?? 0;
        const btm = copy.boxBottomSlabPct ?? 0;
        const wll = copy.boxWallsPct ?? 0;
        const top = copy.boxTopSlabPct ?? 0;
        const wng = copy.boxWingwallsPct ?? 0;
        const bck = copy.boxBackfillPct ?? 0;
        const m = computeStructureStageMetrics('box', [exc, btm, wll, top, wng, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipeToDatePct = m.toDatePct;

        if (field === 'previous') {
          const newPrev = Math.min(100, Math.max(0, val));
          copy.pipePreviousPct = newPrev;
          copy.pipeDailyProgressPct = Math.max(0, Number((m.toDatePct - newPrev).toFixed(2)));
          const newPrevNo = newPrev / 100;
          const newExec = Math.max(0, Number((m.toDateNo - newPrevNo).toFixed(4)));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
        } else if (field === 'daily') {
          const newDaily = Math.min(100, Math.max(0, val));
          copy.pipeDailyProgressPct = newDaily;
          const newExec = Number((newDaily / 100).toFixed(4));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        } else if (field === 'executed') {
          const newExec = Math.max(0, Math.min(1, Number(val.toFixed(4))));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          const newDaily = Math.min(100, Number((newExec * 100).toFixed(2)));
          copy.pipeDailyProgressPct = newDaily;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        }
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('box', targetLoc, selectedDate, updated, project.structureStageWeights?.box);
    }
    triggerDebouncedSave(updated, `Updated Box Culvert ${field} progress`);
  };

  const handlePopulateStandardBoxes = () => {
    const uniquePresets = dedupeLocations(PRESET_BOX_CULVERT_LOCATIONS);
    if (uniquePresets.length === 0) {
      showNotice('warning', 'No preset box culvert locations configured. Use "Add Box Culvert" to add a unique location.');
      return;
    }
    const existingKeys = new Set(
      activities
        .filter(a => a.date === selectedDate && matchesStructType(a, 'box'))
        .map(a => normalizeLocationKey(getStructLocation(a, 'box')))
    );
    const weights = resolveStructureWeightsPct('box', undefined, project.structureStageWeights?.box);
    const newActs: DailyActivityRecord[] = uniquePresets
      .filter(loc => !existingKeys.has(normalizeLocationKey(loc)))
      .map((loc, idx) => {
        const prior = getPreviousRecordForLocation(activities, 'box', loc, selectedDate);
        const m = computeStructureStageMetrics('box', [0, 0, 0, 0, 0, 0], 0, prior, weights);
        return {
          id: 'act_box_era_' + Date.now() + '_' + idx,
          date: selectedDate,
          activityType: '15',
          activityName: 'Box Culvert Construction',
          description: `${loc} - Excavation & Blinding`,
          startStationKm: loc,
          boxCulvertLocation: loc,
          boxCulvertSelectedStage: 'Excavation & Blinding',
          boxExcavationPct: 0,
          boxBottomSlabPct: 0,
          boxWallsPct: 0,
          boxTopSlabPct: 0,
          boxWingwallsPct: 0,
          boxBackfillPct: 0,
          pipePreviousPct: m.previousPct,
          pipeDailyProgressPct: m.dailyProgressPct,
          pipeToDatePct: m.toDatePct,
          stageWeights: weights,
          structureToDateNo: m.toDateNo,
          metricKm: m.dailyExecutedNo,
          quantityExecuted: m.dailyExecutedNo,
          side: 'BHS',
          unit: 'No.',
          qcStatus: 'Approved',
          status: m.isComplete ? 'Completed' : 'Draft',
          weatherCondition: 'Sunny',
          workingHours: 8.0,
          createdAt: new Date().toISOString()
        };
      });
    if (newActs.length === 0) {
      showNotice('warning', 'All standard box culvert locations already exist for today.');
      return;
    }
    triggerDebouncedSave([...activities, ...newActs], 'Populated standard ERA box culverts');
    showNotice('success', `Added ${newActs.length} unique standard box culvert locations for today.`);
  };

  // Slab Culvert Handlers: Custom/default weightages summing to 1.0000 No. when complete
  const handleApplySlabStageUpdate = () => {
    const loc = cleanLocationLabel(customSlabLocation || selectedSlabLocation);
    if (!loc) {
      showNotice('warning', 'Please select or enter a valid Slab Culvert Location before recording stage progress.');
      return;
    }
    if (!selectedSlabStage) {
      showNotice('warning', 'Please select a valid Slab Culvert Construction Stage.');
      return;
    }
    if (selectedSlabStagePct < 0 || selectedSlabStagePct > 100 || isNaN(selectedSlabStagePct)) {
      showNotice('warning', 'Progress percentage must be between 0% and 100%.');
      return;
    }
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'slab', loc, selectedDate);
    const existingIdx = activities.findIndex(a =>
      a.date === selectedDate && matchesStructType(a, 'slab') && normalizeLocationKey(getStructLocation(a, 'slab')) === normLoc
    );
    const updatedList = [...activities];

    if (existingIdx !== -1) {
      const existing = { ...updatedList[existingIdx] };
      const weights = resolveStructureWeightsPct('slab', existing.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
      existing.slabCulvertSelectedStage = selectedSlabStage;
      if (selectedSlabStage === 'Excavation & Footing') existing.slabExcavationPct = selectedSlabStagePct;
      if (selectedSlabStage === 'Abutment Walls') existing.slabAbutmentPct = selectedSlabStagePct;
      if (selectedSlabStage === 'RC Deck Slab') existing.slabDeckPct = selectedSlabStagePct;
      if (selectedSlabStage === 'Wingwalls & Parapet') existing.slabWingwallsPct = selectedSlabStagePct;
      if (selectedSlabStage === 'Bed Pitching') existing.slabPitchingPct = selectedSlabStagePct;
      if (selectedSlabStage === 'Backfill') existing.slabBackfillPct = selectedSlabStagePct;

      const exc = existing.slabExcavationPct ?? 0;
      const abt = existing.slabAbutmentPct ?? 0;
      const dck = existing.slabDeckPct ?? 0;
      const wng = existing.slabWingwallsPct ?? 0;
      const ptc = existing.slabPitchingPct ?? 0;
      const bck = existing.slabBackfillPct ?? 0;

      const m = computeStructureStageMetrics('slab', [exc, abt, dck, wng, ptc, bck], existing.pipePreviousPct ?? 0, prior, weights);
      existing.stageWeights = weights;
      existing.structureToDateNo = m.toDateNo;
      existing.pipePreviousPct = m.previousPct;
      existing.pipeDailyProgressPct = m.dailyProgressPct;
      existing.pipeToDatePct = m.toDatePct;
      existing.quantityExecuted = m.dailyExecutedNo;
      existing.metricKm = m.dailyExecutedNo;
      existing.unit = 'No.';
      existing.updatedAt = new Date().toISOString();
      updatedList[existingIdx] = existing;
    } else {
      const weights = resolveStructureWeightsPct('slab', prior?.stageWeights, project.structureStageWeights?.slab);
      const prevExc = prior?.slabExcavationPct ?? 0;
      const prevAbt = prior?.slabAbutmentPct ?? 0;
      const prevDck = prior?.slabDeckPct ?? 0;
      const prevWng = prior?.slabWingwallsPct ?? 0;
      const prevPtc = prior?.slabPitchingPct ?? 0;
      const prevBck = prior?.slabBackfillPct ?? 0;

      const newExc = selectedSlabStage === 'Excavation & Footing' ? selectedSlabStagePct : prevExc;
      const newAbt = selectedSlabStage === 'Abutment Walls' ? selectedSlabStagePct : prevAbt;
      const newDck = selectedSlabStage === 'RC Deck Slab' ? selectedSlabStagePct : prevDck;
      const newWng = selectedSlabStage === 'Wingwalls & Parapet' ? selectedSlabStagePct : prevWng;
      const newPtc = selectedSlabStage === 'Bed Pitching' ? selectedSlabStagePct : prevPtc;
      const newBck = selectedSlabStage === 'Backfill' ? selectedSlabStagePct : prevBck;

      const m = computeStructureStageMetrics('slab', [newExc, newAbt, newDck, newWng, newPtc, newBck], 0, prior, weights);

      const newAct: DailyActivityRecord = {
        id: 'act_slab_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        date: selectedDate,
        activityType: '16',
        activityName: 'Slab Culvert Construction',
        description: `Slab Culvert at ${loc} - ${selectedSlabStage}`,
        startStationKm: loc,
        slabCulvertLocation: loc,
        slabCulvertSelectedStage: selectedSlabStage,
        slabExcavationPct: newExc,
        slabAbutmentPct: newAbt,
        slabDeckPct: newDck,
        slabWingwallsPct: newWng,
        slabPitchingPct: newPtc,
        slabBackfillPct: newBck,
        pipePreviousPct: m.previousPct,
        pipeDailyProgressPct: m.dailyProgressPct,
        pipeToDatePct: m.toDatePct,
        stageWeights: weights,
        structureToDateNo: m.toDateNo,
        side: 'BHS',
        unit: 'No.',
        metricKm: m.dailyExecutedNo,
        quantityExecuted: m.dailyExecutedNo,
        qcStatus: 'Approved',
        status: m.isComplete ? 'Completed' : 'In Progress',
        weatherCondition: 'Sunny',
        workingHours: 8.0,
        createdAt: new Date().toISOString()
      };
      updatedList.push(newAct);
    }
    syncFutureDates('slab', loc, selectedDate, updatedList, project.structureStageWeights?.slab);
    triggerDebouncedSave(updatedList, `Updated Slab Culvert ${selectedSlabStage} at ${loc}`);
  };

  const handleUpdateSlabStageCell = (actId: string, stageField: keyof DailyActivityRecord, value: number) => {
    const clampedVal = Math.min(100, Math.max(0, value));
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, [stageField]: clampedVal, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.slabCulvertLocation || copy.startStationKm || 'Km 197+200';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'slab', loc, copy.date);
        const weights = resolveStructureWeightsPct('slab', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
        const exc = stageField === 'slabExcavationPct' ? clampedVal : (copy.slabExcavationPct ?? 0);
        const abt = stageField === 'slabAbutmentPct' ? clampedVal : (copy.slabAbutmentPct ?? 0);
        const dck = stageField === 'slabDeckPct' ? clampedVal : (copy.slabDeckPct ?? 0);
        const wng = stageField === 'slabWingwallsPct' ? clampedVal : (copy.slabWingwallsPct ?? 0);
        const ptc = stageField === 'slabPitchingPct' ? clampedVal : (copy.slabPitchingPct ?? 0);
        const bck = stageField === 'slabBackfillPct' ? clampedVal : (copy.slabBackfillPct ?? 0);

        const m = computeStructureStageMetrics('slab', [exc, abt, dck, wng, ptc, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipePreviousPct = m.previousPct;
        copy.pipeDailyProgressPct = m.dailyProgressPct;
        copy.pipeToDatePct = m.toDatePct;
        copy.quantityExecuted = m.dailyExecutedNo;
        copy.metricKm = m.dailyExecutedNo;
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('slab', targetLoc, selectedDate, updated, project.structureStageWeights?.slab);
    }
    triggerDebouncedSave(updated, 'Updated Slab Culvert stage progress');
  };

  const handleUpdateSlabProgressFields = (actId: string, field: 'previous' | 'daily' | 'executed', val: number) => {
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.slabCulvertLocation || copy.startStationKm || 'Slab Culvert';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'slab', loc, copy.date);
        const weights = resolveStructureWeightsPct('slab', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
        const exc = copy.slabExcavationPct ?? 0;
        const abt = copy.slabAbutmentPct ?? 0;
        const dck = copy.slabDeckPct ?? 0;
        const wng = copy.slabWingwallsPct ?? 0;
        const ptc = copy.slabPitchingPct ?? 0;
        const bck = copy.slabBackfillPct ?? 0;
        const m = computeStructureStageMetrics('slab', [exc, abt, dck, wng, ptc, bck], copy.pipePreviousPct ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.pipeToDatePct = m.toDatePct;

        if (field === 'previous') {
          const newPrev = Math.min(100, Math.max(0, val));
          copy.pipePreviousPct = newPrev;
          copy.pipeDailyProgressPct = Math.max(0, Number((m.toDatePct - newPrev).toFixed(2)));
          const newPrevNo = newPrev / 100;
          const newExec = Math.max(0, Number((m.toDateNo - newPrevNo).toFixed(4)));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
        } else if (field === 'daily') {
          const newDaily = Math.min(100, Math.max(0, val));
          copy.pipeDailyProgressPct = newDaily;
          const newExec = Number((newDaily / 100).toFixed(4));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        } else if (field === 'executed') {
          const newExec = Math.max(0, Math.min(1, Number(val.toFixed(4))));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          const newDaily = Math.min(100, Number((newExec * 100).toFixed(2)));
          copy.pipeDailyProgressPct = newDaily;
          copy.pipePreviousPct = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        }
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('slab', targetLoc, selectedDate, updated, project.structureStageWeights?.slab);
    }
    triggerDebouncedSave(updated, `Updated Slab Culvert ${field} progress`);
  };

  const handlePopulateStandardSlabs = () => {
    const uniquePresets = dedupeLocations(PRESET_SLAB_CULVERT_LOCATIONS);
    if (uniquePresets.length === 0) {
      showNotice('warning', 'No preset slab culvert locations configured. Use "Add Slab Culvert" to add a unique location.');
      return;
    }
    const existingKeys = new Set(
      activities
        .filter(a => a.date === selectedDate && matchesStructType(a, 'slab'))
        .map(a => normalizeLocationKey(getStructLocation(a, 'slab')))
    );
    const weights = resolveStructureWeightsPct('slab', undefined, project.structureStageWeights?.slab);
    const newActs: DailyActivityRecord[] = uniquePresets
      .filter(loc => !existingKeys.has(normalizeLocationKey(loc)))
      .map((loc, idx) => {
        const prior = getPreviousRecordForLocation(activities, 'slab', loc, selectedDate);
        const m = computeStructureStageMetrics('slab', [0, 0, 0, 0, 0, 0], 0, prior, weights);
        return {
          id: 'act_slab_era_' + Date.now() + '_' + idx,
          date: selectedDate,
          activityType: '16',
          activityName: 'Slab Culvert Construction',
          description: `${loc} - Excavation & Footing`,
          startStationKm: loc,
          slabCulvertLocation: loc,
          slabCulvertSelectedStage: 'Excavation & Footing',
          slabExcavationPct: 0,
          slabAbutmentPct: 0,
          slabDeckPct: 0,
          slabWingwallsPct: 0,
          slabPitchingPct: 0,
          slabBackfillPct: 0,
          pipePreviousPct: m.previousPct,
          pipeDailyProgressPct: m.dailyProgressPct,
          pipeToDatePct: m.toDatePct,
          stageWeights: weights,
          structureToDateNo: m.toDateNo,
          metricKm: m.dailyExecutedNo,
          quantityExecuted: m.dailyExecutedNo,
          side: 'BHS',
          unit: 'No.',
          qcStatus: 'Approved',
          status: m.isComplete ? 'Completed' : 'Draft',
          weatherCondition: 'Sunny',
          workingHours: 8.0,
          createdAt: new Date().toISOString()
        };
      });
    if (newActs.length === 0) {
      showNotice('warning', 'All standard slab culvert locations already exist for today.');
      return;
    }
    triggerDebouncedSave([...activities, ...newActs], 'Populated standard ERA slab culverts');
    showNotice('success', `Added ${newActs.length} unique standard slab culvert locations for today.`);
  };

  // Bridge Handlers: Custom/default weightages summing to 1.0000 No. when complete
  const handleApplyBridgeStageUpdate = () => {
    const loc = cleanLocationLabel(customBridgeLocation || selectedBridgeLocation);
    if (!loc) {
      showNotice('warning', 'Please select or enter a valid Bridge Location before recording stage progress.');
      return;
    }
    if (!selectedBridgeStage) {
      showNotice('warning', 'Please select a valid Bridge Construction Stage.');
      return;
    }
    if (selectedBridgeStagePct < 0 || selectedBridgeStagePct > 100 || isNaN(selectedBridgeStagePct)) {
      showNotice('warning', 'Progress percentage must be between 0% and 100%.');
      return;
    }
    const normLoc = normalizeLocationKey(loc);
    const prior = getPreviousRecordForLocation(activities, 'bridge', loc, selectedDate);
    const existingIdx = activities.findIndex(a =>
      a.date === selectedDate && matchesStructType(a, 'bridge') && normalizeLocationKey(getStructLocation(a, 'bridge')) === normLoc
    );
    const updatedList = [...activities];

    if (existingIdx !== -1) {
      const existing = { ...updatedList[existingIdx] };
      const weights = resolveStructureWeightsPct('bridge', existing.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
      existing.bridgeSelectedStage = selectedBridgeStage;
      if (selectedBridgeStage === 'Foundation') existing.bridgeFoundationPct = selectedBridgeStagePct;
      if (selectedBridgeStage === 'Abutment') existing.bridgeAbutmentPct = selectedBridgeStagePct;
      if (selectedBridgeStage === 'Pier') existing.bridgePierPct = selectedBridgeStagePct;
      if (selectedBridgeStage === 'Box girder / T-girder') existing.bridgeGirderPct = selectedBridgeStagePct;
      if (selectedBridgeStage === 'Slab') existing.bridgeSlabPct = selectedBridgeStagePct;
      if (selectedBridgeStage === 'Approach & Bearings') existing.bridgeApproachPct = selectedBridgeStagePct;

      const fnd = existing.bridgeFoundationPct ?? 0;
      const abt = existing.bridgeAbutmentPct ?? 0;
      const per = existing.bridgePierPct ?? 0;
      const gdr = existing.bridgeGirderPct ?? 0;
      const slb = existing.bridgeSlabPct ?? 0;
      const app = existing.bridgeApproachPct ?? 0;

      const m = computeStructureStageMetrics('bridge', [fnd, abt, per, gdr, slb, app], existing.bridgePrevious ?? 0, prior, weights);
      existing.stageWeights = weights;
      existing.structureToDateNo = m.toDateNo;
      existing.bridgePrevious = m.previousPct;
      existing.bridgeDailyProgress = m.dailyProgressPct;
      existing.bridgeToDate = m.toDatePct;
      existing.quantityExecuted = m.dailyExecutedNo;
      existing.metricKm = m.dailyExecutedNo;
      existing.unit = 'No.';
      existing.updatedAt = new Date().toISOString();
      updatedList[existingIdx] = existing;
    } else {
      const weights = resolveStructureWeightsPct('bridge', prior?.stageWeights, project.structureStageWeights?.bridge);
      const prevFnd = prior?.bridgeFoundationPct ?? 0;
      const prevAbt = prior?.bridgeAbutmentPct ?? 0;
      const prevPer = prior?.bridgePierPct ?? 0;
      const prevGdr = prior?.bridgeGirderPct ?? 0;
      const prevSlb = prior?.bridgeSlabPct ?? 0;
      const prevApp = prior?.bridgeApproachPct ?? 0;

      const newFnd = selectedBridgeStage === 'Foundation' ? selectedBridgeStagePct : prevFnd;
      const newAbt = selectedBridgeStage === 'Abutment' ? selectedBridgeStagePct : prevAbt;
      const newPer = selectedBridgeStage === 'Pier' ? selectedBridgeStagePct : prevPer;
      const newGdr = selectedBridgeStage === 'Box girder / T-girder' ? selectedBridgeStagePct : prevGdr;
      const newSlb = selectedBridgeStage === 'Slab' ? selectedBridgeStagePct : prevSlb;
      const newApp = selectedBridgeStage === 'Approach & Bearings' ? selectedBridgeStagePct : prevApp;

      const m = computeStructureStageMetrics('bridge', [newFnd, newAbt, newPer, newGdr, newSlb, newApp], 0, prior, weights);

      const newAct: DailyActivityRecord = {
        id: 'act_bridge_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        date: selectedDate,
        activityType: '17',
        activityName: 'Bridge Construction',
        description: `${loc} - ${selectedBridgeStage}`,
        startStationKm: loc,
        bridgeLocation: loc,
        bridgeSelectedStage: selectedBridgeStage,
        bridgeFoundationPct: newFnd,
        bridgeAbutmentPct: newAbt,
        bridgePierPct: newPer,
        bridgeGirderPct: newGdr,
        bridgeSlabPct: newSlb,
        bridgeApproachPct: newApp,
        bridgePrevious: m.previousPct,
        bridgeDailyProgress: m.dailyProgressPct,
        bridgeToDate: m.toDatePct,
        stageWeights: weights,
        structureToDateNo: m.toDateNo,
        side: 'BHS',
        unit: 'No.',
        metricKm: m.dailyExecutedNo,
        quantityExecuted: m.dailyExecutedNo,
        qcStatus: 'Approved',
        status: m.isComplete ? 'Completed' : 'In Progress',
        weatherCondition: 'Sunny',
        workingHours: 8.0,
        createdAt: new Date().toISOString()
      };
      updatedList.push(newAct);
    }
    syncFutureDates('bridge', loc, selectedDate, updatedList, project.structureStageWeights?.bridge);
    triggerDebouncedSave(updatedList, `Updated Bridge ${selectedBridgeStage} at ${loc}`);
  };

  const handleUpdateBridgeStageCell = (actId: string, stageField: keyof DailyActivityRecord, value: number) => {
    const clampedVal = Math.min(100, Math.max(0, value));
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, [stageField]: clampedVal, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.bridgeLocation || copy.startStationKm || 'Km 196+400';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'bridge', loc, copy.date);
        const weights = resolveStructureWeightsPct('bridge', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
        const fnd = stageField === 'bridgeFoundationPct' ? clampedVal : (copy.bridgeFoundationPct ?? 0);
        const abt = stageField === 'bridgeAbutmentPct' ? clampedVal : (copy.bridgeAbutmentPct ?? 0);
        const per = stageField === 'bridgePierPct' ? clampedVal : (copy.bridgePierPct ?? 0);
        const gdr = stageField === 'bridgeGirderPct' ? clampedVal : (copy.bridgeGirderPct ?? 0);
        const slb = stageField === 'bridgeSlabPct' ? clampedVal : (copy.bridgeSlabPct ?? 0);
        const app = stageField === 'bridgeApproachPct' ? clampedVal : (copy.bridgeApproachPct ?? 0);

        const m = computeStructureStageMetrics('bridge', [fnd, abt, per, gdr, slb, app], copy.bridgePrevious ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.bridgePrevious = m.previousPct;
        copy.bridgeDailyProgress = m.dailyProgressPct;
        copy.bridgeToDate = m.toDatePct;
        copy.quantityExecuted = m.dailyExecutedNo;
        copy.metricKm = m.dailyExecutedNo;
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('bridge', targetLoc, selectedDate, updated, project.structureStageWeights?.bridge);
    }
    triggerDebouncedSave(updated, 'Updated Bridge stage progress');
  };

  const handleUpdateBridgeProgressFields = (actId: string, field: 'previous' | 'daily' | 'executed', val: number) => {
    let targetLoc = '';
    const updated = activities.map(a => {
      if (a.id === actId) {
        const copy = { ...a, unit: 'No.', updatedAt: new Date().toISOString() };
        const loc = copy.bridgeLocation || copy.startStationKm || 'Bridge Structure';
        targetLoc = loc;
        const prior = getPreviousRecordForLocation(activities, 'bridge', loc, copy.date);
        const weights = resolveStructureWeightsPct('bridge', copy.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
        const fnd = copy.bridgeFoundationPct ?? 0;
        const abt = copy.bridgeAbutmentPct ?? 0;
        const per = copy.bridgePierPct ?? 0;
        const gdr = copy.bridgeGirderPct ?? 0;
        const slb = copy.bridgeSlabPct ?? 0;
        const app = copy.bridgeApproachPct ?? 0;
        const m = computeStructureStageMetrics('bridge', [fnd, abt, per, gdr, slb, app], copy.bridgePrevious ?? 0, prior, weights);
        copy.stageWeights = weights;
        copy.structureToDateNo = m.toDateNo;
        copy.bridgeToDate = m.toDatePct;

        if (field === 'previous') {
          const newPrev = Math.min(100, Math.max(0, val));
          copy.bridgePrevious = newPrev;
          copy.bridgeDailyProgress = Math.max(0, Number((m.toDatePct - newPrev).toFixed(2)));
          const newPrevNo = newPrev / 100;
          const newExec = Math.max(0, Number((m.toDateNo - newPrevNo).toFixed(4)));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
        } else if (field === 'daily') {
          const newDaily = Math.min(100, Math.max(0, val));
          copy.bridgeDailyProgress = newDaily;
          const newExec = Number((newDaily / 100).toFixed(4));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          copy.bridgePrevious = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        } else if (field === 'executed') {
          const newExec = Math.max(0, Math.min(1, Number(val.toFixed(4))));
          copy.quantityExecuted = newExec;
          copy.metricKm = newExec;
          const newDaily = Math.min(100, Number((newExec * 100).toFixed(2)));
          copy.bridgeDailyProgress = newDaily;
          copy.bridgePrevious = Math.max(0, Number((m.toDatePct - newDaily).toFixed(2)));
        }
        return copy;
      }
      return a;
    });
    if (targetLoc) {
      syncFutureDates('bridge', targetLoc, selectedDate, updated, project.structureStageWeights?.bridge);
    }
    triggerDebouncedSave(updated, `Updated Bridge ${field} progress`);
  };

  const handlePopulateStandardBridges = () => {
    const uniquePresets = dedupeLocations(PRESET_BRIDGE_LOCATIONS);
    if (uniquePresets.length === 0) {
      showNotice('warning', 'No preset bridge locations configured. Use "Add Bridge" to add a unique location.');
      return;
    }
    const existingKeys = new Set(
      activities
        .filter(a => a.date === selectedDate && matchesStructType(a, 'bridge'))
        .map(a => normalizeLocationKey(getStructLocation(a, 'bridge')))
    );
    const weights = resolveStructureWeightsPct('bridge', undefined, project.structureStageWeights?.bridge);
    const newActs: DailyActivityRecord[] = uniquePresets
      .filter(loc => !existingKeys.has(normalizeLocationKey(loc)))
      .map((loc, idx) => {
        const prior = getPreviousRecordForLocation(activities, 'bridge', loc, selectedDate);
        const m = computeStructureStageMetrics('bridge', [0, 0, 0, 0, 0, 0], 0, prior, weights);
        return {
          id: 'act_bridge_era_' + Date.now() + '_' + idx,
          date: selectedDate,
          activityType: '17',
          activityName: 'Bridge Construction',
          description: `${loc} - Foundation`,
          startStationKm: loc,
          bridgeLocation: loc,
          bridgeSelectedStage: 'Foundation',
          bridgeFoundationPct: 0,
          bridgeAbutmentPct: 0,
          bridgePierPct: 0,
          bridgeGirderPct: 0,
          bridgeSlabPct: 0,
          bridgeApproachPct: 0,
          bridgePrevious: m.previousPct,
          bridgeDailyProgress: m.dailyProgressPct,
          bridgeToDate: m.toDatePct,
          stageWeights: weights,
          structureToDateNo: m.toDateNo,
          metricKm: m.dailyExecutedNo,
          quantityExecuted: m.dailyExecutedNo,
          side: 'BHS',
          unit: 'No.',
          qcStatus: 'Approved',
          status: m.isComplete ? 'Completed' : 'Draft',
          weatherCondition: 'Sunny',
          workingHours: 8.0,
          createdAt: new Date().toISOString()
        };
      });
    if (newActs.length === 0) {
      showNotice('warning', 'All standard bridge locations already exist for today.');
      return;
    }
    triggerDebouncedSave([...activities, ...newActs], 'Populated standard ERA bridge structures');
    showNotice('success', `Added ${newActs.length} unique standard bridge locations for today.`);
  };

  // Reusable Sub-Activity Weightage Config Bar for Pipe (14), Box (15), Slab (16), Bridge (17)
  const renderStructureWeightPanel = (structType: SubTableKey, accentColor: 'blue' | 'emerald' | 'indigo' | 'amber') => {
    if (!openWeightPanels[structType]) return null;
    const labels = STRUCTURE_STAGE_LABELS[structType];
    const draft = draftStructureWeights[structType] || DEFAULT_STRUCTURE_STAGE_WEIGHTS[structType];
    const rawSum = draft.reduce((a, b) => a + Math.max(0, Number(b) || 0), 0);
    const norm = normalizeWeightsToOne(draft);
    const borderClass =
      accentColor === 'blue' ? 'border-blue-300 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30' :
      accentColor === 'emerald' ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30' :
      accentColor === 'indigo' ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30' :
      'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30';
    const btnClass =
      accentColor === 'blue' ? 'bg-blue-600 hover:bg-blue-700' :
      accentColor === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700' :
      accentColor === 'indigo' ? 'bg-indigo-600 hover:bg-indigo-700' :
      'bg-amber-600 hover:bg-amber-700';

    return (
      <div className={`border-b p-3 print:hidden ${borderClass}`}>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Sliders className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Sub-Activity Weightages (Converted in No. · All Sub-Activities at 100% = 1.0000 No.)
              </span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono tabular-nums ${
                Math.abs(rawSum - 100) <= 0.1
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              }`}>
                Total Weight: {rawSum.toFixed(1)}% {Math.abs(rawSum - 100) > 0.1 ? '(Auto-normalized to 1.0000 No.)' : '→ 1.0000 No.'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setDraftStructureWeights(prev => ({ ...prev, [structType]: [...DEFAULT_STRUCTURE_STAGE_WEIGHTS[structType]] }))}
                className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
              >
                Reset Equal
              </button>
              <button
                type="button"
                onClick={() => handleSaveDefaultWeights(structType, false)}
                className="px-2.5 py-1 rounded bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
              >
                Save Default
              </button>
              <button
                type="button"
                onClick={() => handleSaveDefaultWeights(structType, true)}
                className={`px-2.5 py-1 rounded text-white text-[11px] font-bold cursor-pointer ${btnClass}`}
              >
                Save &amp; Apply to Today&apos;s Stations
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {labels.map((lbl, idx) => (
              <div key={lbl} className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex flex-col gap-1">
                <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate" title={lbl}>{lbl}</span>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      disabled={isReadonly}
                      value={draft[idx] ?? 0}
                      onChange={e => {
                        const val = Math.max(0, parseFloat(e.target.value) || 0);
                        setDraftStructureWeights(prev => {
                          const nextArr = [...(prev[structType] || DEFAULT_STRUCTURE_STAGE_WEIGHTS[structType])];
                          nextArr[idx] = val;
                          return { ...prev, [structType]: nextArr };
                        });
                      }}
                      className="w-14 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs font-bold font-mono text-center text-slate-900 dark:text-slate-100 outline-none"
                    />
                    <span className="text-[10px] font-bold text-slate-500">%</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400" title="Numeric value when this stage is 100% complete">
                    ={norm[idx].toFixed(3)} No.
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // Reusable per-station inline weightage editor row inside tbody
  const renderStationWeightsRow = (act: DailyActivityRecord, structType: SubTableKey, colSpan: number) => {
    if (expandedStationWeightRowId !== act.id) return null;
    const labels = STRUCTURE_STAGE_LABELS[structType];
    const rowStages = getStructureStageValues(structType, act, 0);
    const activeWeights = resolveStructureWeightsPct(structType, act.stageWeights, project.structureStageWeights?.[structType]);
    const prior = getPreviousRecordForLocation(activities, structType, getStructLocation(act, structType), act.date);
    const prevFallback = structType === 'bridge' ? (act.bridgePrevious ?? 0) : (act.pipePreviousPct ?? 0);
    const metrics = computeStructureStageMetrics(structType, rowStages, prevFallback, prior, activeWeights);

    return (
      <tr className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-300 dark:border-slate-700 print:hidden">
        <td colSpan={colSpan} className="p-2.5">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Station Weightage Override — {getStructLocation(act, structType) || 'Station'} ({act.date}):
                </span>
                <span className="font-mono font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded">
                  To-Date: {metrics.toDateNo.toFixed(4)} / 1.0000 No. ({metrics.toDatePct}%)
                </span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
                  Today: +{metrics.dailyExecutedNo.toFixed(4)} No.
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {!isReadonly && (
                  <button
                    type="button"
                    onClick={() => handleUpdateStationWeights(act.id, structType, [...DEFAULT_STRUCTURE_STAGE_WEIGHTS[structType]])}
                    className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                  >
                    Reset Equal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedStationWeightRowId(null)}
                  className="px-2 py-0.5 rounded bg-slate-800 dark:bg-slate-600 text-white font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {labels.map((lbl, idx) => (
                <div key={lbl} className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-1.5">
                  <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 truncate" title={lbl}>{lbl}</div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <div className="flex items-center gap-0.5">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        disabled={isReadonly}
                        value={activeWeights[idx] ?? 0}
                        onChange={e => {
                          const val = Math.max(0, parseFloat(e.target.value) || 0);
                          const next = [...activeWeights];
                          next[idx] = val;
                          handleUpdateStationWeights(act.id, structType, next);
                        }}
                        className="w-12 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1 py-0.5 text-[11px] font-bold font-mono text-center outline-none"
                      />
                      <span className="text-[10px] text-slate-500">%</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300" title="Earned No. for this stage">
                      {(metrics.weightedStageFractions[idx] ?? 0).toFixed(3)} No.
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </td>
      </tr>
    );
  };

  // Filter raw activities for each structure using single source of truth
  const rawPipeActs = currentActivities.filter(a => matchesStructType(a, 'pipe'));
  const pipeActivities = rawPipeActs.filter(a => {
    if (!matchesActivityStatusFilter(a, workRegisterStatusFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const m = (a.description || '').toLowerCase().includes(q) || (a.startStationKm || '').toLowerCase().includes(q) || (a.pipeLocation || '').toLowerCase().includes(q);
      if (!m) return false;
    }
    return true;
  });

  const rawBoxActs = currentActivities.filter(a => matchesStructType(a, 'box'));
  const boxActivities = rawBoxActs.filter(a => {
    if (!matchesActivityStatusFilter(a, workRegisterStatusFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const m = (a.description || '').toLowerCase().includes(q) || (a.startStationKm || '').toLowerCase().includes(q) || (a.boxCulvertLocation || '').toLowerCase().includes(q);
      if (!m) return false;
    }
    return true;
  });

  const rawSlabActs = currentActivities.filter(a => matchesStructType(a, 'slab'));
  const slabActivities = rawSlabActs.filter(a => {
    if (!matchesActivityStatusFilter(a, workRegisterStatusFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const m = (a.description || '').toLowerCase().includes(q) || (a.startStationKm || '').toLowerCase().includes(q) || (a.slabCulvertLocation || '').toLowerCase().includes(q);
      if (!m) return false;
    }
    return true;
  });

  const rawBridgeActs = currentActivities.filter(a => matchesStructType(a, 'bridge'));
  const bridgeActivities = rawBridgeActs.filter(a => {
    if (!matchesActivityStatusFilter(a, workRegisterStatusFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const m = (a.description || '').toLowerCase().includes(q) || (a.startStationKm || '').toLowerCase().includes(q) || (a.bridgeLocation || '').toLowerCase().includes(q);
      if (!m) return false;
    }
    return true;
  });

  const getAllUniqueLocations = (structType: SubTableKey): string[] => {
    const todayLocs = currentActivities
      .filter(a => matchesStructType(a, structType))
      .map(a => getStructLocation(a, structType));
    const historyLocs = activities
      .filter(a => matchesStructType(a, structType))
      .map(a => getStructLocation(a, structType));
    const presets =
      structType === 'pipe' ? PRESET_PIPE_LOCATIONS :
      structType === 'box' ? PRESET_BOX_CULVERT_LOCATIONS :
      structType === 'slab' ? PRESET_SLAB_CULVERT_LOCATIONS :
      PRESET_BRIDGE_LOCATIONS;
    return dedupeLocations([...todayLocs, ...historyLocs, ...presets]);
  };

  const getDuplicateGroupsOnDate = (structType: SubTableKey, date: string): string[] => {
    const counts = new Map<string, { label: string; count: number }>();
    activities
      .filter(a => a.date === date && matchesStructType(a, structType))
      .forEach(a => {
        const label = cleanLocationLabel(getStructLocation(a, structType));
        const key = normalizeLocationKey(label);
        if (!key) return;
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { label, count: 1 });
      });
    return Array.from(counts.values()).filter(v => v.count > 1).map(v => `${v.label} (${v.count}x)`);
  };

  const handleDeduplicateStructureOnDate = (structType: SubTableKey) => {
    const seen = new Map<string, DailyActivityRecord>();
    const keptIds = new Set<string>();
    const otherActs: DailyActivityRecord[] = [];
    const targetActs: DailyActivityRecord[] = [];

    activities.forEach(a => {
      if (a.date === selectedDate && matchesStructType(a, structType)) {
        targetActs.push(a);
      } else {
        otherActs.push(a);
      }
    });

    // Prefer rows with highest completion (toDateNo), then latest updatedAt/createdAt
    const scoreRow = (r: DailyActivityRecord) => {
      const stages = getStructureStageValues(structType, r, 0);
      const avg = stages.reduce((acc, v) => acc + (Number(v) || 0), 0);
      const ts = new Date(r.updatedAt || r.createdAt || 0).getTime() || 0;
      return { avg, ts };
    };

    targetActs.forEach(r => {
      const key = normalizeLocationKey(getStructLocation(r, structType));
      if (!key) {
        keptIds.add(r.id);
        return;
      }
      const existing = seen.get(key);
      if (!existing) {
        seen.set(key, r);
      } else {
        const sNew = scoreRow(r);
        const sOld = scoreRow(existing);
        if (sNew.avg > sOld.avg || (sNew.avg === sOld.avg && sNew.ts > sOld.ts)) {
          seen.set(key, r);
        }
      }
    });

    seen.forEach(r => keptIds.add(r.id));
    const dedupedTarget = targetActs.filter(r => keptIds.has(r.id));
    const removedCount = targetActs.length - dedupedTarget.length;
    if (removedCount <= 0) {
      showNotice('success', `No duplicate ${structType.toUpperCase()} locations found on ${selectedDate}.`);
      return;
    }

    const updated = [...otherActs, ...dedupedTarget];
    const touchedLocs = dedupeLocations(dedupedTarget.map(r => getStructLocation(r, structType)));
    touchedLocs.forEach(loc => syncFutureDates(structType, loc, selectedDate, updated, project.structureStageWeights?.[structType]));
    triggerDebouncedSave(updated, `Removed ${removedCount} duplicate ${structType} location entries on ${selectedDate}`);
    showNotice('success', `Removed ${removedCount} duplicate ${structType.toUpperCase()} row(s); every location is now unique.`);
  };

  const renderDuplicateBanner = (structType: SubTableKey) => {
    const dupes = getDuplicateGroupsOnDate(structType, selectedDate);
    if (dupes.length === 0) return null;
    return (
      <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-300 dark:border-amber-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Duplicate location(s) detected on {selectedDate}: <strong className="font-mono">{dupes.join(', ')}</strong>. Every location must be unique.
          </span>
        </div>
        {!isReadonly && (
          <button
            type="button"
            onClick={() => handleDeduplicateStructureOnDate(structType)}
            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold shadow-xs cursor-pointer transition"
          >
            Remove Duplicates (Keep Latest)
          </button>
        )}
      </div>
    );
  };

  const handleUpdateStructureLocation = (actId: string, structType: SubTableKey, rawNewLoc: string): boolean => {
    const newLoc = cleanLocationLabel(rawNewLoc);
    if (!newLoc) {
      showNotice('warning', 'Location / station cannot be empty.');
      return false;
    }
    const targetAct = activities.find(a => a.id === actId);
    if (!targetAct) return false;
    const oldLoc = cleanLocationLabel(getStructLocation(targetAct, structType));

    const duplicate = findDuplicateStructureLocation(activities, structType, newLoc, targetAct.date, actId);
    if (duplicate) {
      showNotice('warning', `Duplicate location blocked: "${newLoc}" already exists on ${targetAct.date}. Every location must be unique.`);
      return false;
    }

    const updated = activities.map(a => {
      if (a.id !== actId) return a;
      const copy: DailyActivityRecord = { ...a, updatedAt: new Date().toISOString() };
      applyStructLocationToCopy(copy, structType, newLoc);
      if (oldLoc) {
        copy.description = replaceAllCaseInsensitive(copy.description || '', oldLoc, newLoc);
      }
      return recomputeStructRowMetrics(activities, copy, structType);
    });

    if (oldLoc && normalizeLocationKey(oldLoc) !== normalizeLocationKey(newLoc)) {
      syncFutureDates(structType, oldLoc, selectedDate, updated, project.structureStageWeights?.[structType]);
    }
    syncFutureDates(structType, newLoc, selectedDate, updated, project.structureStageWeights?.[structType]);

    if (structType === 'pipe' && normalizeLocationKey(selectedPipeLocation) === normalizeLocationKey(oldLoc)) {
      setSelectedPipeLocation(newLoc);
    } else if (structType === 'box' && normalizeLocationKey(selectedBoxLocation) === normalizeLocationKey(oldLoc)) {
      setSelectedBoxLocation(newLoc);
    } else if (structType === 'slab' && normalizeLocationKey(selectedSlabLocation) === normalizeLocationKey(oldLoc)) {
      setSelectedSlabLocation(newLoc);
    } else if (structType === 'bridge' && normalizeLocationKey(selectedBridgeLocation) === normalizeLocationKey(oldLoc)) {
      setSelectedBridgeLocation(newLoc);
    }

    triggerDebouncedSave(updated, `Updated ${structType} location from "${oldLoc || 'blank'}" to "${newLoc}"`);
    showNotice('success', `Updated location to "${newLoc}".`);
    return true;
  };

  const handleRenameLocation = (structType: SubTableKey) => {
    const oldL = cleanLocationLabel(renameOldLoc);
    const newL = cleanLocationLabel(renameNewLoc);
    if (!oldL || !newL) {
      showNotice('warning', 'Please select an existing location and enter the new updated location name.');
      return;
    }
    const oldKey = normalizeLocationKey(oldL);
    const newKey = normalizeLocationKey(newL);

    // Block renaming to an already-existing DIFFERENT location (strict uniqueness across all dates)
    if (oldKey !== newKey) {
      const conflict = activities.find(a =>
        matchesStructType(a, structType) &&
        normalizeLocationKey(getStructLocation(a, structType)) === newKey
      );
      if (conflict) {
        showNotice('warning', `Cannot rename to "${newL}" because that location already exists (${conflict.date}). Every location must be unique.`);
        return;
      }
    }

    let renamedCount = 0;
    const updated = activities.map(a => {
      if (!matchesStructType(a, structType)) return a;
      const curLoc = getStructLocation(a, structType);
      if (normalizeLocationKey(curLoc) === oldKey) {
        renamedCount++;
        const copy: DailyActivityRecord = { ...a, updatedAt: new Date().toISOString() };
        applyStructLocationToCopy(copy, structType, newL);
        copy.description = replaceAllCaseInsensitive(copy.description || '', curLoc || oldL, newL);
        return copy;
      }
      return a;
    });

    if (renamedCount === 0) {
      showNotice('warning', `No records found for location "${oldL}".`);
      return;
    }

    // Recompute metrics across updated list for the renamed location
    const recomputed = updated.map(a => {
      if (!matchesStructType(a, structType)) return a;
      if (normalizeLocationKey(getStructLocation(a, structType)) === newKey) {
        return recomputeStructRowMetrics(updated, a, structType);
      }
      return a;
    });
    const earliestDate = recomputed
      .filter(a => matchesStructType(a, structType) && normalizeLocationKey(getStructLocation(a, structType)) === newKey)
      .map(a => a.date)
      .sort()[0];
    if (earliestDate) {
      syncFutureDates(structType, newL, earliestDate, recomputed, project.structureStageWeights?.[structType]);
    }

    if (structType === 'pipe' && normalizeLocationKey(selectedPipeLocation) === oldKey) {
      setSelectedPipeLocation(newL);
    } else if (structType === 'box' && normalizeLocationKey(selectedBoxLocation) === oldKey) {
      setSelectedBoxLocation(newL);
    } else if (structType === 'slab' && normalizeLocationKey(selectedSlabLocation) === oldKey) {
      setSelectedSlabLocation(newL);
    } else if (structType === 'bridge' && normalizeLocationKey(selectedBridgeLocation) === oldKey) {
      setSelectedBridgeLocation(newL);
    }

    triggerDebouncedSave(recomputed, `Renamed ${structType} location from ${oldL} to ${newL}`);
    showNotice('success', `Updated location "${oldL}" to "${newL}" across ${renamedCount} record(s).`);
    setRenamingStructKey(null);
    setRenameOldLoc('');
    setRenameNewLoc('');
  };

  const renderLocationRenameModal = (structType: SubTableKey) => {
    if (renamingStructKey !== structType) return null;
    const existingLocations = getAllUniqueLocations(structType);
    const oldKey = normalizeLocationKey(renameOldLoc);
    const newClean = cleanLocationLabel(renameNewLoc);
    const newKey = normalizeLocationKey(newClean);
    const hasConflict = Boolean(
      newKey &&
      oldKey &&
      newKey !== oldKey &&
      activities.some(a => matchesStructType(a, structType) && normalizeLocationKey(getStructLocation(a, structType)) === newKey)
    );
    const accentBtn =
      structType === 'pipe' ? 'bg-blue-600 hover:bg-blue-500' :
      structType === 'box' ? 'bg-emerald-600 hover:bg-emerald-500' :
      structType === 'slab' ? 'bg-indigo-600 hover:bg-indigo-500' :
      'bg-amber-600 hover:bg-amber-500';
    const accentLabel =
      structType === 'pipe' ? 'text-blue-300' :
      structType === 'box' ? 'text-emerald-300' :
      structType === 'slab' ? 'text-indigo-300' :
      'text-amber-300';

    return (
      <div className="bg-slate-900 border-b border-slate-700 p-3 print:hidden text-white">
        <div className="max-w-2xl bg-slate-800 border border-slate-700 rounded-xl p-3 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-700 pb-2">
            <span className={`text-xs font-bold uppercase tracking-wider ${accentLabel}`}>
              Update and Edit {structType.toUpperCase()} Location / Station (Unique Only)
            </span>
            <button
              type="button"
              onClick={() => setRenamingStructKey(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Select Existing Location:</label>
              <select
                value={renameOldLoc}
                onChange={e => {
                  setRenameOldLoc(e.target.value);
                  setRenameNewLoc(e.target.value);
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded p-1.5 font-mono text-white outline-none cursor-pointer"
              >
                <option value="">-- Choose location to rename --</option>
                {existingLocations.map(l => (
                  <option key={normalizeLocationKey(l)} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">New Updated Location / Station:</label>
              <input
                value={renameNewLoc}
                onChange={e => setRenameNewLoc(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !hasConflict && renameOldLoc && newClean) {
                    e.preventDefault();
                    handleRenameLocation(structType);
                  }
                }}
                placeholder="e.g. 200+450"
                className={`w-full bg-slate-900 border rounded p-1.5 font-mono text-white outline-none ${
                  hasConflict ? 'border-rose-500 focus:border-rose-400' : 'border-slate-700 focus:border-blue-500'
                }`}
              />
              {hasConflict && (
                <p className="text-[11px] text-rose-400 mt-1 font-medium">
                  Duplicate blocked: &ldquo;{newClean}&rdquo; already exists. Choose a unique location.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRenamingStructKey(null)}
              className="px-3 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={hasConflict || !renameOldLoc || !newClean}
              onClick={() => handleRenameLocation(structType)}
              className={`px-4 py-1 ${accentBtn} disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-xs font-bold shadow-sm cursor-pointer`}
            >
              Update &amp; Apply Location
            </button>
          </div>
        </div>
      </div>
    );
  };

  const hasSpecialInSections = sections.some(s => s.id === '14' || s.id === '15' || s.id === '16' || s.id === '17');
  const showPipe = (workRegisterActivityFilter === 'ALL' || workRegisterActivityFilter === '14') && (!hasSpecialInSections || sections.some(s => s.id === '14') || pipeActivities.length > 0);
  const showBox = (workRegisterActivityFilter === 'ALL' || workRegisterActivityFilter === '15' || workRegisterActivityFilter === '14.1') && (!hasSpecialInSections || sections.some(s => s.id === '15' || s.id === '14.1') || boxActivities.length > 0);
  const showSlab = (workRegisterActivityFilter === 'ALL' || workRegisterActivityFilter === '16' || workRegisterActivityFilter === '14.2') && (!hasSpecialInSections || sections.some(s => s.id === '16' || s.id === '14.2') || slabActivities.length > 0);
  const showBridge = (workRegisterActivityFilter === 'ALL' || workRegisterActivityFilter === '17') && (!hasSpecialInSections || sections.some(s => s.id === '17') || bridgeActivities.length > 0);

  const hasAnyRenderedStructure =
    (showPipe && (!showActiveOnly || pipeActivities.length > 0)) ||
    (showBox && (!showActiveOnly || boxActivities.length > 0)) ||
    (showSlab && (!showActiveOnly || slabActivities.length > 0)) ||
    (showBridge && (!showActiveOnly || bridgeActivities.length > 0));

  if (!hasAnyRenderedStructure) {
    return null;
  }

  return (
    <div className="mt-6 space-y-5 print:space-y-6">
      {validationNotice && (
        <div
          role="alert"
          className={`print:hidden px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 shadow-xs ${
            validationNotice.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setValidationNotice(null)}
            className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SECTION HEADER & EXPAND/COLLAPSE CONTROLS */}
      <div className="bg-white dark:bg-slate-900 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
            Special Sub-Registers &amp; Culvert / Bridge Tables
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stage-weighted tracking for RCP Pipes (14), Box Culverts (15), Slab Culverts (16), and Bridges (17).
          </p>
        </div>
        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 print:hidden">
          <button
            type="button"
            onClick={() => toggleAllStructuresVisibility(false)}
            className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 px-2.5 py-1 rounded-md transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={() => toggleAllStructuresVisibility(true)}
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 px-2.5 py-1 rounded-md transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* 14. RCP PIPE CONSTRUCTION STANDALONE TABLE */}
      {showPipe && (!showActiveOnly || pipeActivities.length > 0) && (() => {
        const displayedPipeActs = pipeActivities.filter(a => {
          if (pipeFilterStage === 'ALL') return true;
          return a.pipeSelectedStage === pipeFilterStage;
        });
        const count = pipeActivities.length;
        const pipeDefaultWeights = resolveStructureWeightsPct('pipe', undefined, project.structureStageWeights?.pipe);
        const pipeDefaultNorm = normalizeWeightsToOne(pipeDefaultWeights);
        const pipeMetricsList = pipeActivities.map(a => {
          const loc = a.pipeLocation || a.startStationKm || '';
          const prior = getPreviousRecordForLocation(activities, 'pipe', loc, a.date);
          const weights = resolveStructureWeightsPct('pipe', a.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
          const stages = getStructureStageValues('pipe', a, 0);
          return computeStructureStageMetrics('pipe', stages, a.pipePreviousPct ?? 0, prior, weights);
        });
        const avgExc = count > 0 ? (pipeActivities.reduce((acc, a) => acc + (a.pipeExcavationPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgMas = count > 0 ? (pipeActivities.reduce((acc, a) => acc + (a.pipeMasonryPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPaw = count > 0 ? (pipeActivities.reduce((acc, a) => acc + (a.pipePavedWaterwayPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgIns = count > 0 ? (pipeActivities.reduce((acc, a) => acc + (a.pipeInstallationPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgBck = count > 0 ? (pipeActivities.reduce((acc, a) => acc + (a.pipeBackfillPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPrev = count > 0 ? (pipeActivities.reduce((acc, a, i) => acc + (a.pipePreviousPct ?? pipeMetricsList[i].previousPct), 0) / count).toFixed(1) : '0.0';
        const avgDaily = count > 0 ? (pipeActivities.reduce((acc, a, i) => acc + (a.pipeDailyProgressPct ?? pipeMetricsList[i].dailyProgressPct), 0) / count).toFixed(2) : '0.00';
        const avgToDate = count > 0 ? (pipeMetricsList.reduce((acc, m) => acc + m.toDatePct, 0) / count).toFixed(1) : '0.0';
        const avgToDateNo = count > 0 ? (pipeMetricsList.reduce((acc, m) => acc + m.toDateNo, 0) / count) : 0;
        const totalKm = pipeActivities.reduce((acc, a) => acc + (Number(a.quantityExecuted ?? a.metricKm) || 0), 0);
        const pipeColSpan = (isBulkEditMode ? 1 : 0) + SUB_TABLE_COLS.pipe.length + (!isReadonly ? 1 : 0);

        return (
          <div id="special-structure-pipe" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-900 via-slate-900 to-blue-900 text-white p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="bg-blue-600 text-white text-[10px] uppercase px-2 py-0.5 rounded font-black tracking-wider shadow-xs">
                  ERA Special Sub-Register
                </span>
                <h4 className="text-sm font-black tracking-wide text-white flex items-center gap-1.5">
                  <span>14. RCP Pipe Construction (Reinforced Concrete Pipe Culverts)</span>
                </h4>
                <span className="text-blue-200 text-xs font-normal">
                  ({pipeActivities.length} culvert locations active)
                </span>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setOpenWeightPanels(prev => ({ ...prev, pipe: !prev.pipe }))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                    openWeightPanels.pipe
                      ? 'bg-blue-500 text-white border-blue-300'
                      : 'bg-blue-800/90 hover:bg-blue-700 text-blue-100 hover:text-white border-blue-600/60'
                  }`}
                  title="Configure sub-activity weightages (all 100% = 1.0000 No.)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Weightages</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleStructureVisibility('pipe')}
                  className="bg-blue-800/90 hover:bg-blue-700 text-blue-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-blue-600/60 shadow-xs transition"
                >
                  {hiddenStructureViews.pipe ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{hiddenStructureViews.pipe ? "Show View" : "Hide View"}</span>
                  {hiddenStructureViews.pipe ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
                {!isReadonly && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingStructKey('pipe');
                        const firstLoc = pipeActivities[0]?.pipeLocation || pipeActivities[0]?.startStationKm || '';
                        setRenameOldLoc(firstLoc);
                        setRenameNewLoc(firstLoc);
                      }}
                      className="bg-blue-800 hover:bg-blue-700 text-blue-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 border border-blue-700 transition cursor-pointer"
                      title="Update and edit location name across records"
                    >
                      <span>✏️ Edit Location</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddRowAt('14')}
                      className="bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Location</span>
                    </button>
                    {confirmPopulateKey === 'pipe' ? (
                      <div className="flex items-center gap-1 bg-blue-950 border border-blue-600 rounded-lg px-2 py-0.5">
                        <span className="text-[11px] text-blue-100 font-semibold">Populate presets?</span>
                        <button
                          type="button"
                          onClick={() => {
                            handlePopulateStandardPipes();
                            setConfirmPopulateKey(null);
                          }}
                          className="text-[11px] font-bold bg-blue-600 hover:bg-blue-500 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPopulateKey(null)}
                          className="text-[11px] text-blue-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmPopulateKey('pipe')}
                        className="bg-blue-800 hover:bg-blue-700 text-blue-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 border border-blue-700 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-blue-300" />
                        <span>Populate Standard</span>
                      </button>
                    )}
                    {confirmSectionActionKey === 'del_sec_14' ? (
                      <div className="flex items-center gap-1 bg-rose-950 border border-rose-700 rounded px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteSection('14');
                            setConfirmSectionActionKey(null);
                          }}
                          className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSectionActionKey(null)}
                          className="text-[10px] text-rose-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSectionActionKey('del_sec_14')}
                        className="text-blue-300 hover:text-rose-300 p-1 rounded cursor-pointer"
                        title="Remove section 14"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {renderDuplicateBanner('pipe')}
            {renderLocationRenameModal('pipe')}
            {renderStructureWeightPanel('pipe', 'blue')}

            {/* If Hidden */}
            {hiddenStructureViews.pipe ? (
              <div
                onClick={() => toggleStructureVisibility('pipe')}
                className="bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 cursor-pointer p-3.5 transition flex flex-wrap items-center justify-between gap-3 border-b border-blue-200 dark:border-blue-900"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-bold text-blue-950 dark:text-blue-200">
                    RCP Pipe View Collapsed ({pipeActivities.length} Locations)
                  </span>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                    <span className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-blue-800 dark:text-blue-300">
                      Avg To-Date: {avgToDate}%
                    </span>
                    <span className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Total Extent: {totalKm.toFixed(3)} No.
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline tabular-nums">
                      [ Exc: {avgExc}% | Mas: {avgMas}% | Paw: {avgPaw}% | Inst: {avgIns}% | Backfill: {avgBck}% ]
                    </span>
                  </div>
                </div>
                <div className="text-xs text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1 print:hidden">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Click to Expand Table</span>
                </div>
              </div>
            ) : (
              <>
                {/* Stage Selection & Update Bar */}
                <div className="bg-slate-100/90 dark:bg-slate-800/70 border-b border-slate-300 dark:border-slate-700 p-3 print:hidden">
                  <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-3 shadow-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Select Specific Location &amp; Construction Stage:
                        </span>
                        <span className="text-[11px] text-blue-700 dark:text-blue-300 font-semibold">
                          [ Excavation, Masonry inlet/outlet, Paved Water way, Pipe Installation, Back fill ]
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="text-slate-400 font-medium mr-1 flex items-center gap-1">
                          <Filter className="w-3 h-3" /> Filter:
                        </span>
                        <button
                          type="button"
                          onClick={() => setPipeFilterStage('ALL')}
                          className={`px-2 py-0.5 rounded font-medium transition ${pipeFilterStage === 'ALL' ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                        >
                          All ({pipeActivities.length})
                        </button>
                        {PIPE_CONSTRUCTION_STAGES.map(st => {
                          const stCount = pipeActivities.filter(a => a.pipeSelectedStage === st).length;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setPipeFilterStage(st)}
                              className={`px-2 py-0.5 rounded font-medium transition ${pipeFilterStage === st ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                            >
                              {st} {stCount > 0 ? `(${stCount})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadonly && (
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Station:</span>
                          <select
                            value={selectedPipeLocation}
                            onChange={e => {
                              setSelectedPipeLocation(e.target.value);
                              setCustomPipeLocation('');
                            }}
                            className="bg-transparent font-mono font-bold text-slate-900 dark:text-slate-100 outline-none text-xs cursor-pointer"
                          >
                            {incompletePipeStations.length > 0 ? (
                              incompletePipeStations.map(st => (
                                <option key={normalizeLocationKey(st.location)} value={st.location} className="dark:bg-slate-900">
                                  Stn {st.location} ({st.toDatePct.toFixed(0)}%)
                                </option>
                              ))
                            ) : (
                              <option value="" className="dark:bg-slate-900">No incomplete stations — enter new →</option>
                            )}
                          </select>
                          <input
                            value={customPipeLocation}
                            onChange={e => setCustomPipeLocation(e.target.value)}
                            placeholder="or custom km..."
                            className="w-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-800 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-blue-900 dark:text-blue-200 uppercase">Stage:</span>
                          <select
                            value={selectedPipeStage}
                            onChange={e => setSelectedPipeStage(e.target.value as PipeConstructionStage)}
                            className="bg-transparent font-bold text-blue-800 dark:text-blue-200 outline-none text-xs cursor-pointer"
                          >
                            {(() => {
                              const activeStation = !customPipeLocation.trim()
                                ? incompletePipeStations.find(s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedPipeLocation))
                                : undefined;
                              const stageOptions = activeStation
                                ? activeStation.incompleteStages.map(st => ({ label: st.label, suffix: ` (${st.pct}%)` }))
                                : PIPE_CONSTRUCTION_STAGES.map(st => ({ label: st, suffix: '' }));
                              return stageOptions.map(st => (
                                <option key={st.label} value={st.label} className="dark:bg-slate-900">
                                  {st.label}{st.suffix}
                                </option>
                              ));
                            })()}
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Progress:</span>
                          <div className="flex items-center gap-1">
                            {[0, 50, 70, 85, 95, 100].map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setSelectedPipeStagePct(val)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${selectedPipeStagePct === val ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                              >
                                {val}%
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={selectedPipeStagePct}
                            onChange={e => setSelectedPipeStagePct(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                            className="w-12 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-blue-700 dark:text-blue-300 outline-none"
                          />
                          <span className="font-bold text-slate-600 dark:text-slate-300">%</span>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Executed:</span>
                          <input
                            type="number"
                            step="0.0001"
                            value={selectedPipeStageKm}
                            onChange={e => setSelectedPipeStageKm(parseFloat(e.target.value) || 0)}
                            placeholder="0.0000"
                            className="w-16 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-slate-800 dark:text-slate-100 outline-none"
                          />
                          <span className="text-slate-500 dark:text-slate-400 text-[10px]">No.</span>
                        </div>

                        <div className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[11px] font-mono text-blue-900 dark:text-blue-200">
                          Wt: <strong>{selectedPipePreview.weightPct}%</strong> · Cum: <strong>{selectedPipePreview.toDateNo.toFixed(3)}</strong>/1 No. · Today: <strong>+{selectedPipePreview.dailyNo.toFixed(4)}</strong> No.
                        </div>

                        <button
                          type="button"
                          onClick={handleApplyPipeStageUpdate}
                          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shadow-sm transition flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Record / Update Stage</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Scroll View Controls */}
                <div className="bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-900 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] print:hidden">
                  <div className="flex items-center gap-1.5 text-blue-900 dark:text-blue-200 font-semibold">
                    <span>Scroll Option ({displayedPipeActs.length} pipe rows):</span>
                    <button
                      type="button"
                      onClick={() => setIsPipeScrollEnabled(prev => !prev)}
                      className={`px-2 py-0.5 rounded border font-bold transition cursor-pointer ${
                        isPipeScrollEnabled
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-200 border-blue-300 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                      }`}
                    >
                      {isPipeScrollEnabled ? 'Scroll View: ON (Max 420px)' : 'Scroll View: OFF (Full Height)'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => pipeTableScrollRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}
                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-blue-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-0.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Left</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => pipeTableScrollRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-blue-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>Right</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {isPipeScrollEnabled && (
                      <>
                        <button
                          type="button"
                          onClick={() => pipeTableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                          className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-blue-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-0.5 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Top</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const el = pipeTableScrollRef.current;
                            if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
                          }}
                          className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-blue-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-0.5 cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Bottom</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Table */}
                <div
                  ref={pipeTableScrollRef}
                  className={
                    isPipeScrollEnabled
                      ? 'w-full max-w-full overflow-x-auto overflow-y-auto max-h-[420px] print:max-h-none print:overflow-visible'
                      : 'w-full max-w-full overflow-x-auto print:overflow-visible'
                  }
                >
                  <table
                    className="min-w-full table-fixed text-xs text-left border-collapse"
                    style={{ width: `${getSubTableTotalWidth('pipe')}px` }}
                  >
                    <colgroup>
                      {isBulkEditMode && <col style={{ width: '32px' }} />}
                      {SUB_TABLE_COLS.pipe.map(col => (
                        <col key={col.key} style={{ width: `${subTableColWidths.pipe[col.key] || col.defaultWidth}px` }} />
                      ))}
                      {!isReadonly && <col style={{ width: '56px' }} />}
                    </colgroup>
                    <thead className="sticky top-0 z-20 shadow-xs">
                      <tr className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-[10px] uppercase tracking-wide border-b border-slate-300 dark:border-slate-700">
                        {isBulkEditMode && <th className="p-2 text-center border-r border-slate-300 dark:border-slate-700 print:hidden">✓</th>}
                        {SUB_TABLE_COLS.pipe.map(col => {
                          const isResizingThis = resizingSubCol?.table === 'pipe' && resizingSubCol?.col === col.key;
                          const displayLabel = col.stageIndex !== undefined
                            ? `${col.stageTitle || col.label} (${formatWeightBadge(pipeDefaultNorm[col.stageIndex] ?? 0.2)})`
                            : col.label;
                          return (
                            <th
                              key={col.key}
                              className={`p-2 border-r border-slate-300 dark:border-slate-700 relative group/subcol select-none ${col.headerClass}`}
                            >
                              <span className="block truncate pr-1" title={displayLabel}>{displayLabel}</span>
                              <div
                                role="separator"
                                aria-orientation="vertical"
                                title="Drag to resize column (double-click to reset)"
                                onMouseDown={e => startSubColResize('pipe', col.key, e)}
                                onDoubleClick={() => resetSubColWidth('pipe', col.key)}
                                className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                                  isResizingThis ? 'bg-blue-500/30' : 'hover:bg-blue-400/20'
                                }`}
                              >
                                <span className={`w-[2px] h-3.5 rounded-full transition-colors ${isResizingThis ? 'bg-blue-600 h-full' : 'bg-transparent group-hover/subcol:bg-blue-400/80'}`} />
                              </div>
                            </th>
                          );
                        })}
                        {!isReadonly && <th className="p-2 text-center print:hidden">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedPipeActs.length > 0 ? (
                        displayedPipeActs.map((act, actIdx) => {
                          const loc = act.pipeLocation || act.startStationKm || '200+000';
                          const activeStage = act.pipeSelectedStage || 'Excavation';
                          const exc = act.pipeExcavationPct ?? 0;
                          const mas = act.pipeMasonryPct ?? 0;
                          const paw = act.pipePavedWaterwayPct ?? 0;
                          const ins = act.pipeInstallationPct ?? 0;
                          const bck = act.pipeBackfillPct ?? 0;
                          const prior = getPreviousRecordForLocation(activities, 'pipe', loc, act.date);
                          const weights = resolveStructureWeightsPct('pipe', act.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.pipe);
                          const rowMetrics = computeStructureStageMetrics('pipe', [exc, mas, paw, ins, bck], act.pipePreviousPct ?? 0, prior, weights);
                          const toDateVal = rowMetrics.toDatePct;
                          const hasCustomWeights = Boolean(act.stageWeights && act.stageWeights.length === 5);

                          return (
                            <React.Fragment key={`pipe-${act.id}-${actIdx}`}>
                            <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition border-b border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100">
                              {isBulkEditMode && (
                                <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-800 print:hidden">
                                  <input
                                    type="checkbox"
                                    checked={selectedRowIds.includes(act.id)}
                                    onChange={() => handleToggleSelectRow(act.id)}
                                    className="rounded cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center font-mono font-bold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-900/50">
                                <div className="flex items-center gap-1">
                                  <InlineStructureLocationInput
                                    value={act.pipeLocation || act.startStationKm || ''}
                                    disabled={isReadonly}
                                    onCommit={nextLoc => handleUpdateStructureLocation(act.id, 'pipe', nextLoc)}
                                    className="w-full text-center bg-transparent font-mono font-bold outline-none hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded px-1 transition"
                                    placeholder="200+313"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedStationWeightRowId(prev => prev === act.id ? null : act.id)}
                                    title="Edit sub-activity weightages for this station"
                                    className={`print:hidden shrink-0 px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                      expandedStationWeightRowId === act.id || hasCustomWeights
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-600 hover:border-blue-400'
                                    }`}
                                  >
                                    Wt
                                  </button>
                                </div>
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center bg-blue-50/40 dark:bg-blue-950/20">
                                <select
                                  value={activeStage}
                                  onChange={e => handleCellUpdate(act.id, 'pipeSelectedStage', e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200 font-bold rounded px-1.5 py-1 text-xs outline-none cursor-pointer shadow-2xs hover:border-blue-500"
                                >
                                  {PIPE_CONSTRUCTION_STAGES.map(st => (
                                    <option key={st} value={st} className="dark:bg-slate-900">{st}</option>
                                  ))}
                                  <option value="All Stages" className="dark:bg-slate-900">All Stages</option>
                                </select>
                              </td>
                              <td className={`p-1 border-r border-slate-200 dark:border-slate-800 text-center ${activeStage === 'Excavation' ? 'bg-amber-100/70 dark:bg-amber-900/30 font-bold ring-1 ring-amber-300 dark:ring-amber-700' : ''}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={exc}
                                    onChange={e => handleUpdatePipeStageCell(act.id, 'pipeExcavationPct', parseFloat(e.target.value) || 0)}
                                    className="w-10 text-center bg-transparent font-medium outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">%</span>
                                </div>
                              </td>
                              <td className={`p-1 border-r border-slate-200 dark:border-slate-800 text-center ${activeStage === 'Masonry inlet/outlet' ? 'bg-amber-100/70 dark:bg-amber-900/30 font-bold ring-1 ring-amber-300 dark:ring-amber-700' : ''}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={mas}
                                    onChange={e => handleUpdatePipeStageCell(act.id, 'pipeMasonryPct', parseFloat(e.target.value) || 0)}
                                    className="w-10 text-center bg-transparent font-medium outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">%</span>
                                </div>
                              </td>
                              <td className={`p-1 border-r border-slate-200 dark:border-slate-800 text-center ${activeStage === 'Paved Water way' ? 'bg-amber-100/70 dark:bg-amber-900/30 font-bold ring-1 ring-amber-300 dark:ring-amber-700' : ''}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={paw}
                                    onChange={e => handleUpdatePipeStageCell(act.id, 'pipePavedWaterwayPct', parseFloat(e.target.value) || 0)}
                                    className="w-10 text-center bg-transparent font-medium outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">%</span>
                                </div>
                              </td>
                              <td className={`p-1 border-r border-slate-200 dark:border-slate-800 text-center ${activeStage === 'Pipe Installation' ? 'bg-amber-100/70 dark:bg-amber-900/30 font-bold ring-1 ring-amber-300 dark:ring-amber-700' : ''}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={ins}
                                    onChange={e => handleUpdatePipeStageCell(act.id, 'pipeInstallationPct', parseFloat(e.target.value) || 0)}
                                    className="w-10 text-center bg-transparent font-medium outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">%</span>
                                </div>
                              </td>
                              <td className={`p-1 border-r border-slate-200 dark:border-slate-800 text-center ${activeStage === 'Back fill' ? 'bg-amber-100/70 dark:bg-amber-900/30 font-bold ring-1 ring-amber-300 dark:ring-amber-700' : ''}`}>
                                <div className="flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    value={bck}
                                    onChange={e => handleUpdatePipeStageCell(act.id, 'pipeBackfillPct', parseFloat(e.target.value) || 0)}
                                    className="w-10 text-center bg-transparent font-medium outline-none"
                                  />
                                  <span className="text-[10px] text-slate-400">%</span>
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 font-medium">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={act.pipePreviousPct ?? rowMetrics.previousPct}
                                  onChange={e => handleUpdatePipeProgressFields(act.id, 'previous', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />
                                <span className="text-[10px] text-slate-400">%</span>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-blue-700 dark:text-blue-300 font-bold">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={act.pipeDailyProgressPct ?? rowMetrics.dailyProgressPct}
                                  onChange={e => handleUpdatePipeProgressFields(act.id, 'daily', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent text-blue-700 dark:text-blue-300 font-bold outline-none"
                                />
                                <span className="text-[10px] text-blue-400">%</span>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-bold">
                                <div className={rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {toDateVal}%
                                </div>
                                <div className={`text-[10px] font-mono ${rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {rowMetrics.isComplete ? '1.000 No. ✓' : `${rowMetrics.toDateNo.toFixed(3)} / 1 No.`}
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-mono">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={act.quantityExecuted !== undefined ? act.quantityExecuted : (act.metricKm ?? rowMetrics.dailyExecutedNo)}
                                  onChange={e => handleUpdatePipeProgressFields(act.id, 'executed', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center bg-transparent font-mono font-bold outline-none"
                                />
                              </td>
                              {!isReadonly && (
                                <td className="p-1.5 text-center print:hidden">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingActivity({ ...act });
                                        setIsResourceModalOpen(true);
                                      }}
                                      className="text-slate-400 hover:text-blue-600 p-1 rounded cursor-pointer"
                                    >
                                      <Truck className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRow(act.id)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                            {renderStationWeightsRow(act, 'pipe', pipeColSpan)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={pipeColSpan} className="p-4 text-center text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/50 space-y-2">
                            <p className="text-xs">
                              {pipeFilterStage !== 'ALL'
                                ? `No culvert locations currently marked with stage "${pipeFilterStage}".`
                                : 'No pipe culvert construction locations recorded for today.'}
                            </p>
                            {!isReadonly && (
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleAddRowAt('14')}
                                  className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer"
                                >
                                  + Add First Location
                                </button>
                                <button
                                  type="button"
                                  onClick={handlePopulateStandardPipes}
                                  className="px-3 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-medium transition cursor-pointer"
                                >
                                  Populate 15 Standard ERA Culverts
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}

                      {pipeActivities.length > 0 && (
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-[10px] text-slate-900 dark:text-slate-100 border-b-2 border-slate-300 dark:border-slate-700 tabular-nums">
                          {isBulkEditMode && <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 print:hidden"></td>}
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold">
                            Total ({pipeActivities.length} No.)
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-normal">
                            Averages:
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgExc}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgMas}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgPaw}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgIns}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgBck}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-semibold">{avgPrev}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-blue-700 dark:text-blue-300 font-bold">{avgDaily}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-rose-700 dark:text-rose-400 font-black">
                            <div>{avgToDate}%</div>
                            <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400">{avgToDateNo.toFixed(3)} No.</div>
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                            {totalKm.toFixed(3)} No.
                          </td>
                          {!isReadonly && (
                            <td className="p-1.5 text-center print:hidden">
                              {confirmSectionActionKey === 'clr_sec_14' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleClearSectionEntries('14');
                                    setConfirmSectionActionKey(null);
                                  }}
                                  className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmSectionActionKey('clr_sec_14')}
                                  className="text-[10px] text-rose-500 hover:text-rose-700 font-normal underline cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <HorizontalScrollBar targetRef={pipeTableScrollRef} label="pipe culvert" />
              </>
            )}
          </div>
        );
      })()}

      {/* 15. BOX CULVERT CONSTRUCTION STANDALONE TABLE */}
      {showBox && (!showActiveOnly || boxActivities.length > 0) && (() => {
        const displayedBoxActs = boxActivities.filter(a => {
          if (boxFilterStage === 'ALL') return true;
          return a.boxCulvertSelectedStage === boxFilterStage;
        });
        const count = boxActivities.length;
        const boxDefaultWeights = resolveStructureWeightsPct('box', undefined, project.structureStageWeights?.box);
        const boxDefaultNorm = normalizeWeightsToOne(boxDefaultWeights);
        const boxMetricsList = boxActivities.map(a => {
          const loc = a.boxCulvertLocation || a.startStationKm || '';
          const prior = getPreviousRecordForLocation(activities, 'box', loc, a.date);
          const weights = resolveStructureWeightsPct('box', a.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
          const stages = getStructureStageValues('box', a, 0);
          return computeStructureStageMetrics('box', stages, a.pipePreviousPct ?? 0, prior, weights);
        });
        const avgExc = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxExcavationPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgBtm = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxBottomSlabPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgWll = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxWallsPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgTop = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxTopSlabPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgWng = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxWingwallsPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgBck = count > 0 ? (boxActivities.reduce((acc, a) => acc + (a.boxBackfillPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPrev = count > 0 ? (boxActivities.reduce((acc, a, i) => acc + (a.pipePreviousPct ?? boxMetricsList[i].previousPct), 0) / count).toFixed(1) : '0.0';
        const avgDaily = count > 0 ? (boxActivities.reduce((acc, a, i) => acc + (a.pipeDailyProgressPct ?? boxMetricsList[i].dailyProgressPct), 0) / count).toFixed(2) : '0.00';
        const avgToDate = count > 0 ? (boxMetricsList.reduce((acc, m) => acc + m.toDatePct, 0) / count).toFixed(1) : '0.0';
        const avgToDateNo = count > 0 ? (boxMetricsList.reduce((acc, m) => acc + m.toDateNo, 0) / count) : 0;
        const totalKm = boxActivities.reduce((acc, a) => acc + (Number(a.quantityExecuted ?? a.metricKm) || 0), 0);
        const boxColSpan = (isBulkEditMode ? 1 : 0) + SUB_TABLE_COLS.box.length + (!isReadonly ? 1 : 0);

        return (
          <div id="special-structure-box" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-emerald-900 via-slate-900 to-emerald-900 text-white p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="bg-emerald-600 text-white text-[10px] uppercase px-2 py-0.5 rounded font-black tracking-wider shadow-xs">
                  RC Box Culvert Structure
                </span>
                <h4 className="text-sm font-black tracking-wide text-white flex items-center gap-1.5">
                  <span>15. Box Culvert Construction (Reinforced Concrete Box Culverts)</span>
                </h4>
                <span className="text-emerald-200 text-xs font-normal">
                  ({boxActivities.length} box culverts active)
                </span>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setOpenWeightPanels(prev => ({ ...prev, box: !prev.box }))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                    openWeightPanels.box
                      ? 'bg-emerald-500 text-white border-emerald-300'
                      : 'bg-emerald-800/90 hover:bg-emerald-700 text-emerald-100 hover:text-white border-emerald-600/60'
                  }`}
                  title="Configure sub-activity weightages (all 100% = 1.0000 No.)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Weightages</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleStructureVisibility('box')}
                  className="bg-emerald-800/90 hover:bg-emerald-700 text-emerald-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-emerald-600/60 shadow-xs transition"
                >
                  {hiddenStructureViews.box ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{hiddenStructureViews.box ? "Show View" : "Hide View"}</span>
                  {hiddenStructureViews.box ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
                {!isReadonly && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingStructKey('box');
                        const firstLoc = boxActivities[0]?.boxCulvertLocation || boxActivities[0]?.startStationKm || '';
                        setRenameOldLoc(firstLoc);
                        setRenameNewLoc(firstLoc);
                      }}
                      className="bg-emerald-800 hover:bg-emerald-700 text-emerald-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 border border-emerald-700 transition cursor-pointer"
                      title="Update and edit location name across records"
                    >
                      <span>✏️ Edit Location</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddRowAt('15')}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Box Culvert</span>
                    </button>
                    {confirmPopulateKey === 'box' ? (
                      <div className="flex items-center gap-1 bg-emerald-950 border border-emerald-600 rounded-lg px-2 py-0.5">
                        <span className="text-[11px] text-emerald-100 font-semibold">Populate presets?</span>
                        <button
                          type="button"
                          onClick={() => {
                            handlePopulateStandardBoxes();
                            setConfirmPopulateKey(null);
                          }}
                          className="text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPopulateKey(null)}
                          className="text-[11px] text-emerald-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmPopulateKey('box')}
                        className="bg-emerald-800 hover:bg-emerald-700 text-emerald-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 border border-emerald-700 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-emerald-300" />
                        <span>Populate Standard</span>
                      </button>
                    )}
                    {confirmSectionActionKey === 'del_sec_15' ? (
                      <div className="flex items-center gap-1 bg-rose-950 border border-rose-700 rounded px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteSection('15');
                            setConfirmSectionActionKey(null);
                          }}
                          className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSectionActionKey(null)}
                          className="text-[10px] text-rose-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSectionActionKey('del_sec_15')}
                        className="text-emerald-300 hover:text-rose-300 p-1 rounded cursor-pointer"
                        title="Remove section 15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {renderDuplicateBanner('box')}
            {renderLocationRenameModal('box')}
            {renderStructureWeightPanel('box', 'emerald')}

            {hiddenStructureViews.box ? (
              <div
                onClick={() => toggleStructureVisibility('box')}
                className="bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 cursor-pointer p-3.5 transition flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200 dark:border-emerald-900"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                    Box Culvert View Collapsed ({boxActivities.length} Structures)
                  </span>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                    <span className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-emerald-800 dark:text-emerald-300">
                      Avg To-Date: {avgToDate}%
                    </span>
                    <span className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Total Extent: {totalKm.toFixed(3)} No.
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline tabular-nums">
                      [ Exc: {avgExc}% | Btm: {avgBtm}% | Walls: {avgWll}% | Top: {avgTop}% | Wing: {avgWng}% | Backfill: {avgBck}% ]
                    </span>
                  </div>
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 print:hidden">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Click to Expand Table</span>
                </div>
              </div>
            ) : (
              <>
                <div className="bg-slate-100/90 dark:bg-slate-800/70 border-b border-slate-300 dark:border-slate-700 p-3 print:hidden">
                  <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 shadow-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Select Box Culvert Location &amp; Specific Construction Stage:
                        </span>
                        <span className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                          [ Excavation &amp; Blinding, Bottom Slab, Walls &amp; Stem, Top Slab, Wingwalls &amp; Apron, Backfill ]
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="text-slate-400 font-medium mr-1 flex items-center gap-1">
                          <Filter className="w-3 h-3" /> Filter:
                        </span>
                        <button
                          type="button"
                          onClick={() => setBoxFilterStage('ALL')}
                          className={`px-2 py-0.5 rounded font-medium transition ${boxFilterStage === 'ALL' ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                        >
                          All ({boxActivities.length})
                        </button>
                        {BOX_CULVERT_STAGES.map(st => {
                          const stCount = boxActivities.filter(a => a.boxCulvertSelectedStage === st).length;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setBoxFilterStage(st)}
                              className={`px-2 py-0.5 rounded font-medium transition ${boxFilterStage === st ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                            >
                              {st} {stCount > 0 ? `(${stCount})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadonly && (
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Location:</span>
                          <select
                            value={selectedBoxLocation}
                            onChange={e => {
                              setSelectedBoxLocation(e.target.value);
                              setCustomBoxLocation('');
                            }}
                            className="bg-transparent font-medium text-slate-900 dark:text-slate-100 outline-none text-xs cursor-pointer max-w-xs truncate"
                          >
                            {incompleteBoxStations.length > 0 ? (
                              incompleteBoxStations.map(st => (
                                <option key={normalizeLocationKey(st.location)} value={st.location} className="dark:bg-slate-900">
                                  {st.location} ({st.toDatePct.toFixed(0)}%)
                                </option>
                              ))
                            ) : (
                              <option value="" className="dark:bg-slate-900">No incomplete stations — enter new →</option>
                            )}
                          </select>
                          <input
                            value={customBoxLocation}
                            onChange={e => setCustomBoxLocation(e.target.value)}
                            placeholder="or custom km..."
                            className="w-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200 uppercase">Stage:</span>
                          <select
                            value={selectedBoxStage}
                            onChange={e => setSelectedBoxStage(e.target.value as BoxCulvertStage)}
                            className="bg-transparent font-bold text-emerald-800 dark:text-emerald-200 outline-none text-xs cursor-pointer"
                          >
                            {(() => {
                              const activeStation = !customBoxLocation.trim()
                                ? incompleteBoxStations.find(s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedBoxLocation))
                                : undefined;
                              const stageOptions = activeStation
                                ? activeStation.incompleteStages.map(st => ({ label: st.label, suffix: ` (${st.pct}%)` }))
                                : BOX_CULVERT_STAGES.map(st => ({ label: st, suffix: '' }));
                              return stageOptions.map(st => (
                                <option key={st.label} value={st.label} className="dark:bg-slate-900">
                                  {st.label}{st.suffix}
                                </option>
                              ));
                            })()}
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Progress:</span>
                          <div className="flex items-center gap-1">
                            {[0, 50, 70, 85, 95, 100].map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setSelectedBoxStagePct(val)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${selectedBoxStagePct === val ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                              >
                                {val}%
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={selectedBoxStagePct}
                            onChange={e => setSelectedBoxStagePct(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                            className="w-12 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-emerald-800 dark:text-emerald-300 outline-none"
                          />
                          <span className="font-bold text-slate-600 dark:text-slate-300">%</span>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Executed:</span>
                          <input
                            type="number"
                            step="0.0001"
                            value={selectedBoxStageKm}
                            onChange={e => setSelectedBoxStageKm(parseFloat(e.target.value) || 0)}
                            placeholder="0.0000"
                            className="w-16 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-slate-800 dark:text-slate-100 outline-none"
                          />
                          <span className="text-slate-500 dark:text-slate-400 text-[10px]">No.</span>
                        </div>

                        <div className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-mono text-emerald-900 dark:text-emerald-200">
                          Wt: <strong>{selectedBoxPreview.weightPct}%</strong> · Cum: <strong>{selectedBoxPreview.toDateNo.toFixed(3)}</strong>/1 No. · Today: <strong>+{selectedBoxPreview.dailyNo.toFixed(4)}</strong> No.
                        </div>

                        <button
                          type="button"
                          onClick={handleApplyBoxStageUpdate}
                          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow-sm transition flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Record / Update Stage</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div ref={boxTableScrollRef} className="overflow-x-auto">
                  <table
                    className="min-w-full table-fixed text-xs text-left border-collapse"
                    style={{ width: `${getSubTableTotalWidth('box')}px` }}
                  >
                    <colgroup>
                      {isBulkEditMode && <col style={{ width: '32px' }} />}
                      {SUB_TABLE_COLS.box.map(col => (
                        <col key={col.key} style={{ width: `${subTableColWidths.box[col.key] || col.defaultWidth}px` }} />
                      ))}
                      {!isReadonly && <col style={{ width: '56px' }} />}
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-[10px] uppercase tracking-wide border-b border-slate-300 dark:border-slate-700">
                        {isBulkEditMode && <th className="p-2 text-center border-r border-slate-300 dark:border-slate-700 print:hidden">✓</th>}
                        {SUB_TABLE_COLS.box.map(col => {
                          const isResizingThis = resizingSubCol?.table === 'box' && resizingSubCol?.col === col.key;
                          const displayLabel = col.stageIndex !== undefined
                            ? `${col.stageTitle || col.label} (${formatWeightBadge(boxDefaultNorm[col.stageIndex] ?? 1 / 6)})`
                            : col.label;
                          return (
                            <th
                              key={col.key}
                              className={`p-2 border-r border-slate-300 dark:border-slate-700 relative group/subcol select-none ${col.headerClass}`}
                            >
                              <span className="block truncate pr-1" title={displayLabel}>{displayLabel}</span>
                              <div
                                role="separator"
                                aria-orientation="vertical"
                                title="Drag to resize column (double-click to reset)"
                                onMouseDown={e => startSubColResize('box', col.key, e)}
                                onDoubleClick={() => resetSubColWidth('box', col.key)}
                                className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                                  isResizingThis ? 'bg-emerald-500/30' : 'hover:bg-emerald-400/20'
                                }`}
                              >
                                <span className={`w-[2px] h-3.5 rounded-full transition-colors ${isResizingThis ? 'bg-emerald-600 h-full' : 'bg-transparent group-hover/subcol:bg-emerald-400/80'}`} />
                              </div>
                            </th>
                          );
                        })}
                        {!isReadonly && <th className="p-2 text-center print:hidden">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedBoxActs.length > 0 ? (
                        displayedBoxActs.map((act, actIdx) => {
                          const loc = act.boxCulvertLocation || act.startStationKm || 'Box Culvert';
                          const activeStage = act.boxCulvertSelectedStage || 'Excavation & Blinding';
                          const exc = act.boxExcavationPct ?? 0;
                          const btm = act.boxBottomSlabPct ?? 0;
                          const wll = act.boxWallsPct ?? 0;
                          const top = act.boxTopSlabPct ?? 0;
                          const wng = act.boxWingwallsPct ?? 0;
                          const bck = act.boxBackfillPct ?? 0;
                          const prior = getPreviousRecordForLocation(activities, 'box', loc, act.date);
                          const weights = resolveStructureWeightsPct('box', act.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.box);
                          const rowMetrics = computeStructureStageMetrics('box', [exc, btm, wll, top, wng, bck], act.pipePreviousPct ?? 0, prior, weights);
                          const toDateVal = rowMetrics.toDatePct;
                          const hasCustomWeights = Boolean(act.stageWeights && act.stageWeights.length === 6);

                          return (
                            <React.Fragment key={`box-${act.id}-${actIdx}`}>
                            <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition border-b border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100">
                              {isBulkEditMode && (
                                <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-800 print:hidden">
                                  <input
                                    type="checkbox"
                                    checked={selectedRowIds.includes(act.id)}
                                    onChange={() => handleToggleSelectRow(act.id)}
                                    className="rounded cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-900/50">
                                <div className="flex items-center gap-1">
                                  <InlineStructureLocationInput
                                    value={act.boxCulvertLocation || act.startStationKm || ''}
                                    disabled={isReadonly}
                                    onCommit={nextLoc => handleUpdateStructureLocation(act.id, 'box', nextLoc)}
                                    placeholder="Box Culvert @ Km..."
                                    className="w-full text-center bg-transparent font-medium outline-none hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded px-1 transition"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedStationWeightRowId(prev => prev === act.id ? null : act.id)}
                                    title="Edit sub-activity weightages for this station"
                                    className={`print:hidden shrink-0 px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                      expandedStationWeightRowId === act.id || hasCustomWeights
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-600 hover:border-emerald-400'
                                    }`}
                                  >
                                    Wt
                                  </button>
                                </div>
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center bg-emerald-50/40 dark:bg-emerald-950/20">
                                <select
                                  value={activeStage}
                                  onChange={e => handleCellUpdate(act.id, 'boxCulvertSelectedStage', e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200 font-bold rounded px-1.5 py-1 text-xs outline-none cursor-pointer"
                                >
                                  {BOX_CULVERT_STAGES.map(st => (
                                    <option key={st} value={st} className="dark:bg-slate-900">{st}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={exc}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxExcavationPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={btm}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxBottomSlabPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={wll}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxWallsPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={top}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxTopSlabPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={wng}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxWingwallsPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={bck}
                                  onChange={e => handleUpdateBoxStageCell(act.id, 'boxBackfillPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 font-medium">
                                <input
                                  type="number"
                                  value={act.pipePreviousPct ?? rowMetrics.previousPct}
                                  onChange={e => handleUpdateBoxProgressFields(act.id, 'previous', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-emerald-700 dark:text-emerald-300 font-bold">
                                <input
                                  type="number"
                                  value={act.pipeDailyProgressPct ?? rowMetrics.dailyProgressPct}
                                  onChange={e => handleUpdateBoxProgressFields(act.id, 'daily', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent text-emerald-700 dark:text-emerald-300 font-bold outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-bold">
                                <div className={rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {toDateVal}%
                                </div>
                                <div className={`text-[10px] font-mono ${rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {rowMetrics.isComplete ? '1.000 No. ✓' : `${rowMetrics.toDateNo.toFixed(3)} / 1 No.`}
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-mono">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={act.quantityExecuted !== undefined ? act.quantityExecuted : (act.metricKm ?? rowMetrics.dailyExecutedNo)}
                                  onChange={e => handleUpdateBoxProgressFields(act.id, 'executed', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center bg-transparent font-mono font-bold outline-none"
                                />
                              </td>
                              {!isReadonly && (
                                <td className="p-1.5 text-center print:hidden">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingActivity({ ...act });
                                        setIsResourceModalOpen(true);
                                      }}
                                      className="text-slate-400 hover:text-emerald-600 p-1 rounded cursor-pointer"
                                    >
                                      <Truck className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRow(act.id)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                            {renderStationWeightsRow(act, 'box', boxColSpan)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={boxColSpan} className="p-4 text-center text-slate-400 italic">
                            No box culvert records for this date. Use the bar above to record progress or click "Populate Standard Box Culverts".
                          </td>
                        </tr>
                      )}

                      {boxActivities.length > 0 && (
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-[10px] text-slate-900 dark:text-slate-100 border-b-2 border-slate-300 dark:border-slate-700 tabular-nums">
                          {isBulkEditMode && <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 print:hidden"></td>}
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold">
                            Total ({boxActivities.length} Structures)
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-normal">
                            Averages:
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgExc}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgBtm}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgWll}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgTop}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgWng}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgBck}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-semibold">{avgPrev}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-emerald-700 dark:text-emerald-300 font-bold">{avgDaily}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-rose-700 dark:text-rose-400 font-black">
                            <div>{avgToDate}%</div>
                            <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400">{avgToDateNo.toFixed(3)} No.</div>
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                            {totalKm.toFixed(3)} No.
                          </td>
                          {!isReadonly && (
                            <td className="p-1.5 text-center print:hidden">
                              {confirmSectionActionKey === 'clr_sec_15' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleClearSectionEntries('15');
                                    setConfirmSectionActionKey(null);
                                  }}
                                  className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmSectionActionKey('clr_sec_15')}
                                  className="text-[10px] text-rose-500 hover:text-rose-700 font-normal underline cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <HorizontalScrollBar targetRef={boxTableScrollRef} label="box culvert" />
              </>
            )}
          </div>
        );
      })()}

      {/* 16. SLAB CULVERT CONSTRUCTION STANDALONE TABLE */}
      {showSlab && (!showActiveOnly || slabActivities.length > 0) && (() => {
        const displayedSlabActs = slabActivities.filter(a => {
          if (slabFilterStage === 'ALL') return true;
          return a.slabCulvertSelectedStage === slabFilterStage;
        });
        const count = slabActivities.length;
        const slabDefaultWeights = resolveStructureWeightsPct('slab', undefined, project.structureStageWeights?.slab);
        const slabDefaultNorm = normalizeWeightsToOne(slabDefaultWeights);
        const slabMetricsList = slabActivities.map(a => {
          const loc = a.slabCulvertLocation || a.startStationKm || '';
          const prior = getPreviousRecordForLocation(activities, 'slab', loc, a.date);
          const weights = resolveStructureWeightsPct('slab', a.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
          const stages = getStructureStageValues('slab', a, 0);
          return computeStructureStageMetrics('slab', stages, a.pipePreviousPct ?? 0, prior, weights);
        });
        const avgExc = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabExcavationPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgAbt = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabAbutmentPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgDck = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabDeckPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgWng = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabWingwallsPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPtc = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabPitchingPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgBck = count > 0 ? (slabActivities.reduce((acc, a) => acc + (a.slabBackfillPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPrev = count > 0 ? (slabActivities.reduce((acc, a, i) => acc + (a.pipePreviousPct ?? slabMetricsList[i].previousPct), 0) / count).toFixed(1) : '0.0';
        const avgDaily = count > 0 ? (slabActivities.reduce((acc, a, i) => acc + (a.pipeDailyProgressPct ?? slabMetricsList[i].dailyProgressPct), 0) / count).toFixed(2) : '0.00';
        const avgToDate = count > 0 ? (slabMetricsList.reduce((acc, m) => acc + m.toDatePct, 0) / count).toFixed(1) : '0.0';
        const avgToDateNo = count > 0 ? (slabMetricsList.reduce((acc, m) => acc + m.toDateNo, 0) / count) : 0;
        const totalKm = slabActivities.reduce((acc, a) => acc + (Number(a.quantityExecuted ?? a.metricKm) || 0), 0);
        const slabColSpan = (isBulkEditMode ? 1 : 0) + SUB_TABLE_COLS.slab.length + (!isReadonly ? 1 : 0);

        return (
          <div id="special-structure-slab" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-950 text-white p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="bg-indigo-600 text-white text-[10px] uppercase px-2 py-0.5 rounded font-black tracking-wider shadow-xs">
                  RC Slab Culvert Structure
                </span>
                <h4 className="text-sm font-black tracking-wide text-white flex items-center gap-1.5">
                  <span>16. Slab Culvert Construction (Reinforced Concrete Slab Culverts)</span>
                </h4>
                <span className="text-indigo-200 text-xs font-normal">
                  ({slabActivities.length} slab culverts active)
                </span>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setOpenWeightPanels(prev => ({ ...prev, slab: !prev.slab }))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                    openWeightPanels.slab
                      ? 'bg-indigo-500 text-white border-indigo-300'
                      : 'bg-indigo-800/90 hover:bg-indigo-700 text-indigo-100 hover:text-white border-indigo-600/60'
                  }`}
                  title="Configure sub-activity weightages (all 100% = 1.0000 No.)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Weightages</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleStructureVisibility('slab')}
                  className="bg-indigo-800/90 hover:bg-indigo-700 text-indigo-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-indigo-600/60 shadow-xs transition"
                >
                  {hiddenStructureViews.slab ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{hiddenStructureViews.slab ? "Show View" : "Hide View"}</span>
                  {hiddenStructureViews.slab ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
                {!isReadonly && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingStructKey('slab');
                        const firstLoc = slabActivities[0]?.slabCulvertLocation || slabActivities[0]?.startStationKm || '';
                        setRenameOldLoc(firstLoc);
                        setRenameNewLoc(firstLoc);
                      }}
                      className="bg-indigo-800 hover:bg-indigo-700 text-indigo-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 border border-indigo-700 transition cursor-pointer"
                      title="Update and edit location name across records"
                    >
                      <span>✏️ Edit Location</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddRowAt('16')}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Slab Culvert</span>
                    </button>
                    {confirmPopulateKey === 'slab' ? (
                      <div className="flex items-center gap-1 bg-indigo-950 border border-indigo-600 rounded-lg px-2 py-0.5">
                        <span className="text-[11px] text-indigo-100 font-semibold">Populate presets?</span>
                        <button
                          type="button"
                          onClick={() => {
                            handlePopulateStandardSlabs();
                            setConfirmPopulateKey(null);
                          }}
                          className="text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPopulateKey(null)}
                          className="text-[11px] text-indigo-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmPopulateKey('slab')}
                        className="bg-indigo-800 hover:bg-indigo-700 text-indigo-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 border border-indigo-700 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-indigo-300" />
                        <span>Populate Standard</span>
                      </button>
                    )}
                    {confirmSectionActionKey === 'del_sec_16' ? (
                      <div className="flex items-center gap-1 bg-rose-950 border border-rose-700 rounded px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteSection('16');
                            setConfirmSectionActionKey(null);
                          }}
                          className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSectionActionKey(null)}
                          className="text-[10px] text-rose-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSectionActionKey('del_sec_16')}
                        className="text-indigo-300 hover:text-rose-300 p-1 rounded cursor-pointer"
                        title="Remove section 16"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {renderDuplicateBanner('slab')}
            {renderLocationRenameModal('slab')}
            {renderStructureWeightPanel('slab', 'indigo')}

            {hiddenStructureViews.slab ? (
              <div
                onClick={() => toggleStructureVisibility('slab')}
                className="bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/50 cursor-pointer p-3.5 transition flex flex-wrap items-center justify-between gap-3 border-b border-indigo-200 dark:border-indigo-900"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-bold text-indigo-950 dark:text-indigo-200">
                    Slab Culvert View Collapsed ({slabActivities.length} Structures)
                  </span>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                    <span className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-indigo-800 dark:text-indigo-300">
                      Avg To-Date: {avgToDate}%
                    </span>
                    <span className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Total Extent: {totalKm.toFixed(3)} No.
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline tabular-nums">
                      [ Exc: {avgExc}% | Abt: {avgAbt}% | Deck: {avgDck}% | Wing: {avgWng}% | Pitch: {avgPtc}% | Backfill: {avgBck}% ]
                    </span>
                  </div>
                </div>
                <div className="text-xs text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-1 print:hidden">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Click to Expand Table</span>
                </div>
              </div>
            ) : (
              <>
                <div className="bg-slate-100/90 dark:bg-slate-800/70 border-b border-slate-300 dark:border-slate-700 p-3 print:hidden">
                  <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-xl p-3 shadow-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Select Slab Culvert Location &amp; Specific Construction Stage:
                        </span>
                        <span className="text-[11px] text-indigo-900 dark:text-indigo-300 font-semibold">
                          [ Excavation &amp; Footing, Abutment Walls, RC Deck Slab, Wingwalls &amp; Parapet, Bed Pitching, Backfill ]
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="text-slate-400 font-medium mr-1 flex items-center gap-1">
                          <Filter className="w-3 h-3" /> Filter:
                        </span>
                        <button
                          type="button"
                          onClick={() => setSlabFilterStage('ALL')}
                          className={`px-2 py-0.5 rounded font-medium transition ${slabFilterStage === 'ALL' ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                        >
                          All ({slabActivities.length})
                        </button>
                        {SLAB_CULVERT_STAGES.map(st => {
                          const stCount = slabActivities.filter(a => a.slabCulvertSelectedStage === st).length;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setSlabFilterStage(st)}
                              className={`px-2 py-0.5 rounded font-medium transition ${slabFilterStage === st ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                            >
                              {st} {stCount > 0 ? `(${stCount})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadonly && (
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Location:</span>
                          <select
                            value={selectedSlabLocation}
                            onChange={e => {
                              setSelectedSlabLocation(e.target.value);
                              setCustomSlabLocation('');
                            }}
                            className="bg-transparent font-medium text-slate-900 dark:text-slate-100 outline-none text-xs cursor-pointer max-w-xs truncate"
                          >
                            {incompleteSlabStations.length > 0 ? (
                              incompleteSlabStations.map(st => (
                                <option key={normalizeLocationKey(st.location)} value={st.location} className="dark:bg-slate-900">
                                  {st.location} ({st.toDatePct.toFixed(0)}%)
                                </option>
                              ))
                            ) : (
                              <option value="" className="dark:bg-slate-900">No incomplete stations — enter new →</option>
                            )}
                          </select>
                          <input
                            value={customSlabLocation}
                            onChange={e => setCustomSlabLocation(e.target.value)}
                            placeholder="or custom km..."
                            className="w-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-300 dark:border-indigo-800 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 uppercase">Stage:</span>
                          <select
                            value={selectedSlabStage}
                            onChange={e => setSelectedSlabStage(e.target.value as SlabCulvertStage)}
                            className="bg-transparent font-bold text-indigo-900 dark:text-indigo-200 outline-none text-xs cursor-pointer"
                          >
                            {(() => {
                              const activeStation = !customSlabLocation.trim()
                                ? incompleteSlabStations.find(s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedSlabLocation))
                                : undefined;
                              const stageOptions = activeStation
                                ? activeStation.incompleteStages.map(st => ({ label: st.label, suffix: ` (${st.pct}%)` }))
                                : SLAB_CULVERT_STAGES.map(st => ({ label: st, suffix: '' }));
                              return stageOptions.map(st => (
                                <option key={st.label} value={st.label} className="dark:bg-slate-900">
                                  {st.label}{st.suffix}
                                </option>
                              ));
                            })()}
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Progress:</span>
                          <div className="flex items-center gap-1">
                            {[0, 50, 70, 85, 95, 100].map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setSelectedSlabStagePct(val)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${selectedSlabStagePct === val ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                              >
                                {val}%
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={selectedSlabStagePct}
                            onChange={e => setSelectedSlabStagePct(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                            className="w-12 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-indigo-900 dark:text-indigo-300 outline-none"
                          />
                          <span className="font-bold text-slate-600 dark:text-slate-300">%</span>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Executed:</span>
                          <input
                            type="number"
                            step="0.0001"
                            value={selectedSlabStageKm}
                            onChange={e => setSelectedSlabStageKm(parseFloat(e.target.value) || 0)}
                            placeholder="0.0000"
                            className="w-16 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-slate-800 dark:text-slate-100 outline-none"
                          />
                          <span className="text-slate-500 dark:text-slate-400 text-[10px]">No.</span>
                        </div>

                        <div className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-mono text-indigo-900 dark:text-indigo-200">
                          Wt: <strong>{selectedSlabPreview.weightPct}%</strong> · Cum: <strong>{selectedSlabPreview.toDateNo.toFixed(3)}</strong>/1 No. · Today: <strong>+{selectedSlabPreview.dailyNo.toFixed(4)}</strong> No.
                        </div>

                        <button
                          type="button"
                          onClick={handleApplySlabStageUpdate}
                          className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs shadow-sm transition flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Record / Update Stage</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div ref={slabTableScrollRef} className="overflow-x-auto">
                  <table
                    className="min-w-full table-fixed text-xs text-left border-collapse"
                    style={{ width: `${getSubTableTotalWidth('slab')}px` }}
                  >
                    <colgroup>
                      {isBulkEditMode && <col style={{ width: '32px' }} />}
                      {SUB_TABLE_COLS.slab.map(col => (
                        <col key={col.key} style={{ width: `${subTableColWidths.slab[col.key] || col.defaultWidth}px` }} />
                      ))}
                      {!isReadonly && <col style={{ width: '56px' }} />}
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-[10px] uppercase tracking-wide border-b border-slate-300 dark:border-slate-700">
                        {isBulkEditMode && <th className="p-2 text-center border-r border-slate-300 dark:border-slate-700 print:hidden">✓</th>}
                        {SUB_TABLE_COLS.slab.map(col => {
                          const isResizingThis = resizingSubCol?.table === 'slab' && resizingSubCol?.col === col.key;
                          const displayLabel = col.stageIndex !== undefined
                            ? `${col.stageTitle || col.label} (${formatWeightBadge(slabDefaultNorm[col.stageIndex] ?? 1 / 6)})`
                            : col.label;
                          return (
                            <th
                              key={col.key}
                              className={`p-2 border-r border-slate-300 dark:border-slate-700 relative group/subcol select-none ${col.headerClass}`}
                            >
                              <span className="block truncate pr-1" title={displayLabel}>{displayLabel}</span>
                              <div
                                role="separator"
                                aria-orientation="vertical"
                                title="Drag to resize column (double-click to reset)"
                                onMouseDown={e => startSubColResize('slab', col.key, e)}
                                onDoubleClick={() => resetSubColWidth('slab', col.key)}
                                className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                                  isResizingThis ? 'bg-indigo-500/30' : 'hover:bg-indigo-400/20'
                                }`}
                              >
                                <span className={`w-[2px] h-3.5 rounded-full transition-colors ${isResizingThis ? 'bg-indigo-600 h-full' : 'bg-transparent group-hover/subcol:bg-indigo-400/80'}`} />
                              </div>
                            </th>
                          );
                        })}
                        {!isReadonly && <th className="p-2 text-center print:hidden">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedSlabActs.length > 0 ? (
                        displayedSlabActs.map((act, actIdx) => {
                          const loc = act.slabCulvertLocation || act.startStationKm || 'Slab Culvert';
                          const activeStage = act.slabCulvertSelectedStage || 'Excavation & Footing';
                          const exc = act.slabExcavationPct ?? 0;
                          const abt = act.slabAbutmentPct ?? 0;
                          const dck = act.slabDeckPct ?? 0;
                          const wng = act.slabWingwallsPct ?? 0;
                          const ptc = act.slabPitchingPct ?? 0;
                          const bck = act.slabBackfillPct ?? 0;
                          const prior = getPreviousRecordForLocation(activities, 'slab', loc, act.date);
                          const weights = resolveStructureWeightsPct('slab', act.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.slab);
                          const rowMetrics = computeStructureStageMetrics('slab', [exc, abt, dck, wng, ptc, bck], act.pipePreviousPct ?? 0, prior, weights);
                          const toDateVal = rowMetrics.toDatePct;
                          const hasCustomWeights = Boolean(act.stageWeights && act.stageWeights.length === 6);

                          return (
                            <React.Fragment key={`slab-${act.id}-${actIdx}`}>
                            <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition border-b border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100">
                              {isBulkEditMode && (
                                <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-800 print:hidden">
                                  <input
                                    type="checkbox"
                                    checked={selectedRowIds.includes(act.id)}
                                    onChange={() => handleToggleSelectRow(act.id)}
                                    className="rounded cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-900/50">
                                <div className="flex items-center gap-1">
                                  <InlineStructureLocationInput
                                    value={act.slabCulvertLocation || act.startStationKm || ''}
                                    disabled={isReadonly}
                                    onCommit={nextLoc => handleUpdateStructureLocation(act.id, 'slab', nextLoc)}
                                    placeholder="Slab Culvert @ Km..."
                                    className="w-full text-center bg-transparent font-medium outline-none hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded px-1 transition"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedStationWeightRowId(prev => prev === act.id ? null : act.id)}
                                    title="Edit sub-activity weightages for this station"
                                    className={`print:hidden shrink-0 px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                      expandedStationWeightRowId === act.id || hasCustomWeights
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-600 hover:border-indigo-400'
                                    }`}
                                  >
                                    Wt
                                  </button>
                                </div>
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 text-center bg-indigo-50/40 dark:bg-indigo-950/20">
                                <select
                                  value={activeStage}
                                  onChange={e => handleCellUpdate(act.id, 'slabCulvertSelectedStage', e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-800 text-indigo-950 dark:text-indigo-200 font-bold rounded px-1.5 py-1 text-xs outline-none cursor-pointer"
                                >
                                  {SLAB_CULVERT_STAGES.map(st => (
                                    <option key={st} value={st} className="dark:bg-slate-900">{st}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={exc}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabExcavationPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={abt}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabAbutmentPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={dck}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabDeckPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={wng}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabWingwallsPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={ptc}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabPitchingPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={bck}
                                  onChange={e => handleUpdateSlabStageCell(act.id, 'slabBackfillPct', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 font-medium">
                                <input
                                  type="number"
                                  value={act.pipePreviousPct ?? rowMetrics.previousPct}
                                  onChange={e => handleUpdateSlabProgressFields(act.id, 'previous', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-indigo-700 dark:text-indigo-300 font-bold">
                                <input
                                  type="number"
                                  value={act.pipeDailyProgressPct ?? rowMetrics.dailyProgressPct}
                                  onChange={e => handleUpdateSlabProgressFields(act.id, 'daily', parseFloat(e.target.value) || 0)}
                                  className="w-10 text-center bg-transparent text-indigo-700 dark:text-indigo-300 font-bold outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-bold">
                                <div className={rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {toDateVal}%
                                </div>
                                <div className={`text-[10px] font-mono ${rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {rowMetrics.isComplete ? '1.000 No. ✓' : `${rowMetrics.toDateNo.toFixed(3)} / 1 No.`}
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-mono">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={act.quantityExecuted !== undefined ? act.quantityExecuted : (act.metricKm ?? rowMetrics.dailyExecutedNo)}
                                  onChange={e => handleUpdateSlabProgressFields(act.id, 'executed', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center bg-transparent font-mono font-bold outline-none"
                                />
                              </td>
                              {!isReadonly && (
                                <td className="p-1.5 text-center print:hidden">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingActivity({ ...act });
                                        setIsResourceModalOpen(true);
                                      }}
                                      className="text-slate-400 hover:text-indigo-600 p-1 rounded cursor-pointer"
                                    >
                                      <Truck className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRow(act.id)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                            {renderStationWeightsRow(act, 'slab', slabColSpan)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={slabColSpan} className="p-4 text-center text-slate-400 italic">
                            No slab culvert records for this date. Use the bar above to record progress or click "Populate Standard Slab Culverts".
                          </td>
                        </tr>
                      )}

                      {slabActivities.length > 0 && (
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-[10px] text-slate-900 dark:text-slate-100 border-b-2 border-slate-300 dark:border-slate-700 tabular-nums">
                          {isBulkEditMode && <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 print:hidden"></td>}
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold">
                            Total ({slabActivities.length} Structures)
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-normal">
                            Averages:
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgExc}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgAbt}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgDck}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgWng}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgPtc}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgBck}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-semibold">{avgPrev}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-indigo-700 dark:text-indigo-300 font-bold">{avgDaily}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-rose-700 dark:text-rose-400 font-black">
                            <div>{avgToDate}%</div>
                            <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400">{avgToDateNo.toFixed(3)} No.</div>
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                            {totalKm.toFixed(3)} No.
                          </td>
                          {!isReadonly && (
                            <td className="p-1.5 text-center print:hidden">
                              {confirmSectionActionKey === 'clr_sec_16' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleClearSectionEntries('16');
                                    setConfirmSectionActionKey(null);
                                  }}
                                  className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmSectionActionKey('clr_sec_16')}
                                  className="text-[10px] text-rose-500 hover:text-rose-700 font-normal underline cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <HorizontalScrollBar targetRef={slabTableScrollRef} label="slab culvert" />
              </>
            )}
          </div>
        );
      })()}

      {/* 17. BRIDGE CONSTRUCTION STANDALONE TABLE */}
      {showBridge && (!showActiveOnly || bridgeActivities.length > 0) && (() => {
        const displayedBridgeActs = bridgeActivities.filter(a => {
          if (bridgeFilterStage === 'ALL') return true;
          return a.bridgeSelectedStage === bridgeFilterStage;
        });
        const count = bridgeActivities.length;
        const bridgeDefaultWeights = resolveStructureWeightsPct('bridge', undefined, project.structureStageWeights?.bridge);
        const bridgeDefaultNorm = normalizeWeightsToOne(bridgeDefaultWeights);
        const bridgeMetricsList = bridgeActivities.map(a => {
          const loc = a.bridgeLocation || a.startStationKm || '';
          const prior = getPreviousRecordForLocation(activities, 'bridge', loc, a.date);
          const weights = resolveStructureWeightsPct('bridge', a.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
          const stages = getStructureStageValues('bridge', a, 0);
          return computeStructureStageMetrics('bridge', stages, a.bridgePrevious ?? 0, prior, weights);
        });
        const avgFnd = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgeFoundationPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgAbt = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgeAbutmentPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPer = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgePierPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgGdr = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgeGirderPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgSlb = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgeSlabPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgApp = count > 0 ? (bridgeActivities.reduce((acc, a) => acc + (a.bridgeApproachPct ?? 0), 0) / count).toFixed(1) : '0.0';
        const avgPrev = count > 0 ? (bridgeActivities.reduce((acc, a, i) => acc + (a.bridgePrevious ?? bridgeMetricsList[i].previousPct), 0) / count).toFixed(1) : '0.0';
        const avgDaily = count > 0 ? (bridgeActivities.reduce((acc, a, i) => acc + (a.bridgeDailyProgress ?? bridgeMetricsList[i].dailyProgressPct), 0) / count).toFixed(2) : '0.00';
        const avgToDate = count > 0 ? (bridgeMetricsList.reduce((acc, m) => acc + m.toDatePct, 0) / count).toFixed(1) : '0.0';
        const avgToDateNo = count > 0 ? (bridgeMetricsList.reduce((acc, m) => acc + m.toDateNo, 0) / count) : 0;
        const totalKm = bridgeActivities.reduce((acc, a) => acc + (Number(a.quantityExecuted ?? a.metricKm) || 0), 0);
        const bridgeColSpan = (isBulkEditMode ? 1 : 0) + SUB_TABLE_COLS.bridge.length + (!isReadonly ? 1 : 0);

        return (
          <div id="special-structure-bridge" className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-amber-950 text-white p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="bg-amber-600 text-white text-[10px] uppercase px-2 py-0.5 rounded font-black tracking-wider shadow-xs">
                  Bridge Structures Sub-Register
                </span>
                <h4 className="text-sm font-black tracking-wide text-white flex items-center gap-1.5">
                  <span>17. Bridge Construction (Major Crossings &amp; River Overpasses)</span>
                </h4>
                <span className="text-amber-200 text-xs font-normal">
                  ({bridgeActivities.length} bridge structures active)
                </span>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setOpenWeightPanels(prev => ({ ...prev, bridge: !prev.bridge }))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                    openWeightPanels.bridge
                      ? 'bg-amber-500 text-white border-amber-300'
                      : 'bg-amber-800/90 hover:bg-amber-700 text-amber-100 hover:text-white border-amber-600/60'
                  }`}
                  title="Configure sub-activity weightages (all 100% = 1.0000 No.)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Weightages</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleStructureVisibility('bridge')}
                  className="bg-amber-800/90 hover:bg-amber-700 text-amber-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-amber-600/60 shadow-xs transition"
                >
                  {hiddenStructureViews.bridge ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{hiddenStructureViews.bridge ? "Show View" : "Hide View"}</span>
                  {hiddenStructureViews.bridge ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
                {!isReadonly && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingStructKey('bridge');
                        const firstLoc = bridgeActivities[0]?.bridgeLocation || bridgeActivities[0]?.startStationKm || getAllUniqueLocations('bridge')[0] || '';
                        setRenameOldLoc(firstLoc);
                        setRenameNewLoc(firstLoc);
                      }}
                      className="bg-amber-800 hover:bg-amber-700 text-amber-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 border border-amber-700 transition cursor-pointer"
                      title="Update and edit location name across records"
                    >
                      <span>✏️ Edit Location</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddRowAt('17')}
                      className="bg-amber-600 hover:bg-amber-500 text-white px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Bridge</span>
                    </button>
                    {confirmPopulateKey === 'bridge' ? (
                      <div className="flex items-center gap-1 bg-amber-950 border border-amber-600 rounded-lg px-2 py-0.5">
                        <span className="text-[11px] text-amber-100 font-semibold">Populate presets?</span>
                        <button
                          type="button"
                          onClick={() => {
                            handlePopulateStandardBridges();
                            setConfirmPopulateKey(null);
                          }}
                          className="text-[11px] font-bold bg-amber-600 hover:bg-amber-500 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPopulateKey(null)}
                          className="text-[11px] text-amber-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmPopulateKey('bridge')}
                        className="bg-amber-800 hover:bg-amber-700 text-amber-100 hover:text-white px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 border border-amber-700 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-amber-300" />
                        <span>Populate Standard</span>
                      </button>
                    )}
                    {confirmSectionActionKey === 'del_sec_17' ? (
                      <div className="flex items-center gap-1 bg-rose-950 border border-rose-700 rounded px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleDeleteSection('17');
                            setConfirmSectionActionKey(null);
                          }}
                          className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSectionActionKey(null)}
                          className="text-[10px] text-rose-200 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSectionActionKey('del_sec_17')}
                        className="text-amber-300 hover:text-rose-300 p-1 rounded cursor-pointer"
                        title="Remove section 17"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {renderDuplicateBanner('bridge')}
            {renderLocationRenameModal('bridge')}
            {renderStructureWeightPanel('bridge', 'amber')}

            {hiddenStructureViews.bridge ? (
              <div
                onClick={() => toggleStructureVisibility('bridge')}
                className="bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 cursor-pointer p-3.5 transition flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 dark:border-amber-900"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
                    Bridge View Collapsed ({bridgeActivities.length} Structures)
                  </span>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap">
                    <span className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                      Avg To-Date: {avgToDate}%
                    </span>
                    <span className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                      Total Extent: {totalKm.toFixed(3)} No.
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline tabular-nums">
                      [ Fnd: {avgFnd}% | Abt: {avgAbt}% | Pier: {avgPer}% | Girder: {avgGdr}% | Slab: {avgSlb}% | Approach: {avgApp}% ]
                    </span>
                  </div>
                </div>
                <div className="text-xs text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1 print:hidden">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Click to Expand Table</span>
                </div>
              </div>
            ) : (
              <>
                <div className="bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 p-3 print:hidden">
                  <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl p-3 shadow-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Select Bridge Location &amp; Specific Construction Stage:
                        </span>
                        <span className="text-[11px] text-amber-900 dark:text-amber-300 font-semibold">
                          [ Foundation, Abutment, Pier, Box girder / T-girder, Slab, Approach &amp; Bearings ]
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="text-slate-400 font-medium mr-1 flex items-center gap-1">
                          <Filter className="w-3 h-3" /> Filter:
                        </span>
                        <button
                          type="button"
                          onClick={() => setBridgeFilterStage('ALL')}
                          className={`px-2 py-0.5 rounded font-medium transition ${bridgeFilterStage === 'ALL' ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                        >
                          All ({bridgeActivities.length})
                        </button>
                        {BRIDGE_CONSTRUCTION_STAGES.map(st => {
                          const stCount = bridgeActivities.filter(a => a.bridgeSelectedStage === st).length;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setBridgeFilterStage(st)}
                              className={`px-2 py-0.5 rounded font-medium transition ${bridgeFilterStage === st ? 'bg-amber-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                            >
                              {st} {stCount > 0 ? `(${stCount})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {!isReadonly && (
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Bridge Location:</span>
                          <select
                            value={selectedBridgeLocation}
                            onChange={e => {
                              setSelectedBridgeLocation(e.target.value);
                              setCustomBridgeLocation('');
                            }}
                            className="bg-transparent font-medium text-slate-900 dark:text-slate-100 outline-none text-xs cursor-pointer max-w-xs truncate"
                          >
                            {incompleteBridgeStations.length > 0 ? (
                              incompleteBridgeStations.map(st => (
                                <option key={normalizeLocationKey(st.location)} value={st.location} className="dark:bg-slate-900">
                                  {st.location} ({st.toDatePct.toFixed(0)}%)
                                </option>
                              ))
                            ) : (
                              <option value="" className="dark:bg-slate-900">No incomplete stations — enter new →</option>
                            )}
                          </select>
                          <input
                            value={customBridgeLocation}
                            onChange={e => setCustomBridgeLocation(e.target.value)}
                            placeholder="or custom km..."
                            className="w-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:border-amber-500"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 uppercase">Stage:</span>
                          <select
                            value={selectedBridgeStage}
                            onChange={e => setSelectedBridgeStage(e.target.value as BridgeConstructionStage)}
                            className="bg-transparent font-bold text-amber-900 dark:text-amber-200 outline-none text-xs cursor-pointer"
                          >
                            {(() => {
                              const activeStation = !customBridgeLocation.trim()
                                ? incompleteBridgeStations.find(s => normalizeLocationKey(s.location) === normalizeLocationKey(selectedBridgeLocation))
                                : undefined;
                              const stageOptions = activeStation
                                ? activeStation.incompleteStages.map(st => ({ label: st.label, suffix: ` (${st.pct}%)` }))
                                : BRIDGE_CONSTRUCTION_STAGES.map(st => ({ label: st, suffix: '' }));
                              return stageOptions.map(st => (
                                <option key={st.label} value={st.label} className="dark:bg-slate-900">
                                  {st.label}{st.suffix}
                                </option>
                              ));
                            })()}
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Progress:</span>
                          <div className="flex items-center gap-1">
                            {[0, 25, 50, 75, 90, 100].map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setSelectedBridgeStagePct(val)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition ${selectedBridgeStagePct === val ? 'bg-amber-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                              >
                                {val}%
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={selectedBridgeStagePct}
                            onChange={e => setSelectedBridgeStagePct(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                            className="w-12 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-amber-800 dark:text-amber-300 outline-none"
                          />
                          <span className="font-bold text-slate-600 dark:text-slate-300">%</span>
                        </div>

                        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">Executed:</span>
                          <input
                            type="number"
                            step="0.0001"
                            value={selectedBridgeStageKm}
                            onChange={e => setSelectedBridgeStageKm(parseFloat(e.target.value) || 0)}
                            placeholder="0.0000"
                            className="w-16 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-1 py-0.5 font-bold text-slate-800 dark:text-slate-100 outline-none"
                          />
                          <span className="text-slate-500 dark:text-slate-400 text-[10px]">No.</span>
                        </div>

                        <div className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] font-mono text-amber-900 dark:text-amber-200">
                          Wt: <strong>{selectedBridgePreview.weightPct}%</strong> · Cum: <strong>{selectedBridgePreview.toDateNo.toFixed(3)}</strong>/1 No. · Today: <strong>+{selectedBridgePreview.dailyNo.toFixed(4)}</strong> No.
                        </div>

                        <button
                          type="button"
                          onClick={handleApplyBridgeStageUpdate}
                          className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shadow-sm transition flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Record / Update Stage</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div ref={bridgeTableScrollRef} className="overflow-x-auto">
                  <table
                    className="min-w-full table-fixed text-xs text-left border-collapse"
                    style={{ width: `${getSubTableTotalWidth('bridge')}px` }}
                  >
                    <colgroup>
                      {isBulkEditMode && <col style={{ width: '32px' }} />}
                      {SUB_TABLE_COLS.bridge.map(col => (
                        <col key={col.key} style={{ width: `${subTableColWidths.bridge[col.key] || col.defaultWidth}px` }} />
                      ))}
                      {!isReadonly && <col style={{ width: '56px' }} />}
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-[10px] uppercase tracking-wide border-b border-slate-300 dark:border-slate-700">
                        {isBulkEditMode && <th className="p-2 text-center border-r border-slate-300 dark:border-slate-700 print:hidden">✓</th>}
                        {SUB_TABLE_COLS.bridge.map(col => {
                          const isResizingThis = resizingSubCol?.table === 'bridge' && resizingSubCol?.col === col.key;
                          const displayLabel = col.stageIndex !== undefined
                            ? `${col.stageTitle || col.label} (${formatWeightBadge(bridgeDefaultNorm[col.stageIndex] ?? 1 / 6)})`
                            : col.label;
                          return (
                            <th
                              key={col.key}
                              className={`p-2 border-r border-slate-300 dark:border-slate-700 relative group/subcol select-none ${col.headerClass}`}
                            >
                              <span className="block truncate pr-1" title={displayLabel}>{displayLabel}</span>
                              <div
                                role="separator"
                                aria-orientation="vertical"
                                title="Drag to resize column (double-click to reset)"
                                onMouseDown={e => startSubColResize('bridge', col.key, e)}
                                onDoubleClick={() => resetSubColWidth('bridge', col.key)}
                                className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                                  isResizingThis ? 'bg-amber-500/30' : 'hover:bg-amber-400/20'
                                }`}
                              >
                                <span className={`w-[2px] h-3.5 rounded-full transition-colors ${isResizingThis ? 'bg-amber-600 h-full' : 'bg-transparent group-hover/subcol:bg-amber-500/80'}`} />
                              </div>
                            </th>
                          );
                        })}
                        {!isReadonly && <th className="p-2 text-center print:hidden">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedBridgeActs.length > 0 ? (
                        displayedBridgeActs.map((act, actIdx) => {
                          const loc = act.bridgeLocation || act.startStationKm || 'Bridge Structure';
                          const activeStage = act.bridgeSelectedStage || 'Foundation';
                          const fnd = act.bridgeFoundationPct ?? 0;
                          const abt = act.bridgeAbutmentPct ?? 0;
                          const per = act.bridgePierPct ?? 0;
                          const gdr = act.bridgeGirderPct ?? 0;
                          const slb = act.bridgeSlabPct ?? 0;
                          const app = act.bridgeApproachPct ?? 0;
                          const prior = getPreviousRecordForLocation(activities, 'bridge', loc, act.date);
                          const weights = resolveStructureWeightsPct('bridge', act.stageWeights ?? prior?.stageWeights, project.structureStageWeights?.bridge);
                          const rowMetrics = computeStructureStageMetrics('bridge', [fnd, abt, per, gdr, slb, app], act.bridgePrevious ?? 0, prior, weights);
                          const toDateVal = rowMetrics.toDatePct;
                          const hasCustomWeights = Boolean(act.stageWeights && act.stageWeights.length === 6);

                          return (
                            <React.Fragment key={`bridge-${act.id}-${actIdx}`}>
                            <tr className="hover:bg-amber-50/30 dark:hover:bg-amber-950/20 transition border-b border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-100">
                              {isBulkEditMode && (
                                <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-800 print:hidden">
                                  <input
                                    type="checkbox"
                                    checked={selectedRowIds.includes(act.id)}
                                    onChange={() => handleToggleSelectRow(act.id)}
                                    className="rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-800 font-semibold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-900/50">
                                <div className="flex items-center gap-1">
                                  <InlineStructureLocationInput
                                    value={act.bridgeLocation || act.startStationKm || ''}
                                    disabled={isReadonly}
                                    onCommit={nextLoc => handleUpdateStructureLocation(act.id, 'bridge', nextLoc)}
                                    placeholder="Bridge @ Km..."
                                    className="w-full bg-transparent font-medium text-slate-900 dark:text-slate-100 outline-none hover:bg-white dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 rounded px-1 transition"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setExpandedStationWeightRowId(prev => prev === act.id ? null : act.id)}
                                    title="Edit sub-activity weightages for this station"
                                    className={`print:hidden shrink-0 px-1 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                      expandedStationWeightRowId === act.id || hasCustomWeights
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-white dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-600 hover:border-amber-400'
                                    }`}
                                  >
                                    Wt
                                  </button>
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 text-center">
                                <select
                                  value={activeStage}
                                  onChange={e => handleCellUpdate(act.id, 'bridgeSelectedStage', e.target.value as BridgeConstructionStage)}
                                  className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded px-1.5 py-0.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 shadow-xs cursor-pointer focus:outline-amber-500"
                                >
                                  {BRIDGE_CONSTRUCTION_STAGES.map(st => (
                                    <option key={st} value={st} className="dark:bg-slate-900">{st}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={fnd}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgeFoundationPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={abt}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgeAbutmentPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={per}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgePierPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={gdr}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgeGirderPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={slb}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgeSlabPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  value={app}
                                  onChange={e => handleUpdateBridgeStageCell(act.id, 'bridgeApproachPct', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent rounded font-bold text-slate-800 dark:text-slate-100 outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 font-medium">
                                <input
                                  type="number"
                                  value={act.bridgePrevious ?? rowMetrics.previousPct}
                                  onChange={e => handleUpdateBridgeProgressFields(act.id, 'previous', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent text-slate-500 dark:text-slate-400 font-medium outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center text-amber-700 dark:text-amber-300 font-bold">
                                <input
                                  type="number"
                                  step="0.1"
                                  value={act.bridgeDailyProgress ?? rowMetrics.dailyProgressPct}
                                  onChange={e => handleUpdateBridgeProgressFields(act.id, 'daily', parseFloat(e.target.value) || 0)}
                                  className="w-12 text-center bg-transparent text-amber-700 dark:text-amber-300 font-bold outline-none"
                                />%
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-black bg-rose-50/30 dark:bg-rose-950/20">
                                <div className={rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                                  {toDateVal}%
                                </div>
                                <div className={`text-[10px] font-mono font-bold ${rowMetrics.isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {rowMetrics.isComplete ? '1.000 No. ✓' : `${rowMetrics.toDateNo.toFixed(3)} / 1 No.`}
                                </div>
                              </td>
                              <td className="p-1 border-r border-slate-200 dark:border-slate-800 text-center font-mono font-bold text-slate-800 dark:text-slate-100">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={act.quantityExecuted !== undefined ? act.quantityExecuted : (act.metricKm ?? rowMetrics.dailyExecutedNo)}
                                  onChange={e => handleUpdateBridgeProgressFields(act.id, 'executed', parseFloat(e.target.value) || 0)}
                                  placeholder="0.0000"
                                  className="w-16 text-center bg-transparent font-mono font-bold text-slate-900 dark:text-slate-100 outline-none"
                                />
                              </td>
                              {!isReadonly && (
                                <td className="p-1 text-center print:hidden">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingActivity({ ...act });
                                        setIsResourceModalOpen(true);
                                      }}
                                      className="text-slate-400 hover:text-amber-600 p-1 rounded cursor-pointer"
                                    >
                                      <Truck className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRow(act.id)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                            {renderStationWeightsRow(act, 'bridge', bridgeColSpan)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={bridgeColSpan} className="p-4 text-center text-slate-400 italic">
                            No bridge records for this date. Use the bar above to record progress or click "Populate Standard Bridges".
                          </td>
                        </tr>
                      )}

                      {bridgeActivities.length > 0 && (
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-[10px] text-slate-900 dark:text-slate-100 border-b-2 border-slate-300 dark:border-slate-700 tabular-nums">
                          {isBulkEditMode && <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 print:hidden"></td>}
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center uppercase tracking-wider text-slate-600 dark:text-slate-300 font-bold">
                            Total ({bridgeActivities.length} Structures)
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-normal">
                            Averages:
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgFnd}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgAbt}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgPer}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgGdr}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgSlb}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-bold text-slate-700 dark:text-slate-200">{avgApp}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-slate-500 dark:text-slate-400 font-semibold">{avgPrev}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-amber-700 dark:text-amber-300 font-bold">{avgDaily}%</td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center text-rose-700 dark:text-rose-400 font-black">
                            <div>{avgToDate}%</div>
                            <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400">{avgToDateNo.toFixed(3)} No.</div>
                          </td>
                          <td className="p-1.5 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                            {totalKm.toFixed(3)} No.
                          </td>
                          {!isReadonly && (
                            <td className="p-1.5 text-center print:hidden">
                              {confirmSectionActionKey === 'clr_sec_17' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleClearSectionEntries('17');
                                    setConfirmSectionActionKey(null);
                                  }}
                                  className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmSectionActionKey('clr_sec_17')}
                                  className="text-[10px] text-rose-500 hover:text-rose-700 font-normal underline cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <HorizontalScrollBar targetRef={bridgeTableScrollRef} label="bridge" />
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
};
