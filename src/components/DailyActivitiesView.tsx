import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Plus, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  Truck, Trash2, DownloadCloud, X,
  Activity, Sun, AlertTriangle, ClipboardList,
  Calendar, Factory, CheckSquare, Square, Sliders, RefreshCw,
  Check, Printer, RotateCcw, FileText, Search, Users, Save, MessageSquare, Link2, Lock,
  CalendarDays, Package, Filter, ShieldAlert, Wrench, FileDown
} from 'lucide-react';
import {
  Project,
  DailyActivityRecord,
  User,
  DailyProductionItem,
  QtyItem,
  DailySiteLogEntry,
  DailyActivityLaborItem,
  DailyEquipmentFleetItem,
  DailyIdleEquipmentRecord,
  DailySafetyIncidentRecord,
  DailyMaterialItem,
  DailyTomorrowPlanItem,
  SiteEquipmentRegistryItem,
  SiteEquipmentStatus
} from '../types';
import {
  createDefaultLaborSummary,
  createDefaultProductionList,
  createDefaultEquipmentFleet,
  createDefaultMaterialsList,
  createDefaultSiteChallenges,
  createDefaultTomorrowPlans,
  broadcastDailyActivitiesSync,
  resolveLogisticsProductionContext,
  buildProductionListFromLogistics,
  reconcileProductionListWithLogistics,
  syncDailyProductionToLogistics,
  createLogisticsProductionItemFromDaily,
  extractUnitFromLogisticsItem,
  SAFETY_INCIDENT_TYPES,
  SAFETY_INCIDENT_SEVERITIES,
  IDLE_EQUIPMENT_CATEGORIES
} from '../lib/dailyActivitiesSync';
import { downloadDailyProgressReportPdf } from '../lib/dailyProgressReportPdf';
import eraLogo from '../assets/logo.png';
import HorizontalScrollBar from './HorizontalScrollBar';
import {
  SpecialStructuresStandaloneTables,
  computeStructureStageMetrics,
  getPreviousRecordForLocation,
  resolveStructureWeightsPct,
  getStructureStageValues,
  cleanLocationLabel,
  normalizeLocationKey,
  findDuplicateStructureLocation,
  generateUniqueStructureLocation,
  syncFutureDates,
  getIncompleteStructureStations,
  STRUCTURE_STAGE_LABELS,
  SubTableKey
} from './SpecialStructuresStandaloneTables';
import { MonthlyKmAccomplishmentSummary } from './MonthlyKmAccomplishmentSummary';
import { DailyActivitiesSummaryDashboard } from './DailyActivitiesSummaryDashboard';
import { EquipmentFleetManager } from './EquipmentFleetManager';
import {
  getActiveEquipmentForDate,
  getActivePlateLocksForDate,
  getCompletedPlatesForDate,
  normalizePlateNumber,
  statusToCounts,
  STRUCTURE_SUB_ACTIVITY_OPTIONS,
  syncResourceMobilizationAvailabilityFromRegistry
} from '../lib/equipmentFleetRegistry';
import DailyActivitiesCalendar from './DailyActivitiesCalendar';

interface DailyActivitiesViewProps {
  project: Project;
  allProjects?: Project[];
  onUpdateProject: (updatedProject: Partial<Project>, actionDesc: string) => void;
  isReadonly?: boolean;
  currentUserObj?: User | null;
}

export interface WorkRegisterSectionDef {
  id: string;
  name: string;
  metrics: string[];
  parent?: string;
  isSpecial?: boolean;
  customLabel?: string;
  isCustom?: boolean;
}

export type EquipmentFleetItem = DailyEquipmentFleetItem;

export const MEASUREMENT_UNITS = [
  'km',
  'm',
  'm³',
  'm²',
  'pcs',
  'Tons',
  '%',
  'Units',
  'No.',
  'Trip'
];

export const PIPE_CONSTRUCTION_STAGES = [
  'Excavation',
  'Masonry inlet/outlet',
  'Paved Water way',
  'Pipe Installation',
  'Back fill'
] as const;

export type PipeConstructionStage = typeof PIPE_CONSTRUCTION_STAGES[number];

export const PRESET_PIPE_LOCATIONS = [
 
];

export const SAMPLE_ERA_PIPE_RECORDS: Partial<DailyActivityRecord>[] = [];

// BRIDGE CONSTRUCTION STAGES & PRESETS
export const BRIDGE_CONSTRUCTION_STAGES = [
  'Foundation',
  'Abutment',
  'Pier',
  'Box girder / T-girder',
  'Slab',
  'Approach & Bearings'
] as const;

export type BridgeConstructionStage = typeof BRIDGE_CONSTRUCTION_STAGES[number];

export const PRESET_BRIDGE_LOCATIONS = [
  
];

export const SAMPLE_ERA_BRIDGE_RECORDS: Partial<DailyActivityRecord>[] = [
 
];

// BOX CULVERT CONSTRUCTION STAGES & PRESETS
export const BOX_CULVERT_STAGES = [
  'Excavation & Blinding',
  'Bottom Slab',
  'Walls & Stem',
  'Top Slab',
  'Wingwalls & Apron',
  'Backfill'
] as const;

export type BoxCulvertStage = typeof BOX_CULVERT_STAGES[number];

export const PRESET_BOX_CULVERT_LOCATIONS = [
  
];

export const SAMPLE_ERA_BOX_CULVERT_RECORDS: Partial<DailyActivityRecord>[] = [
  
];

// SLAB CULVERT CONSTRUCTION STAGES & PRESETS
export const SLAB_CULVERT_STAGES = [
  'Excavation & Footing',
  'Abutment Walls',
  'RC Deck Slab',
  'Wingwalls & Parapet',
  'Bed Pitching',
  'Backfill'
] as const;

export type SlabCulvertStage = typeof SLAB_CULVERT_STAGES[number];

export const PRESET_SLAB_CULVERT_LOCATIONS = [
  
];

export const SAMPLE_ERA_SLAB_CULVERT_RECORDS: Partial<DailyActivityRecord>[] = [
  
];

export interface ActivityTemplate {
  id: string;
  name: string;
  description: string;
  activities: Partial<DailyActivityRecord>[];
}

export const DEFAULT_ACTIVITY_TEMPLATES: ActivityTemplate[] = [
  {
    id: 'tpl_standard_pipes',
    name: 'Standard 15 RCP Pipe Culverts Package',
    description: 'Pre-fills the 15 standard ERA reinforced concrete pipe culverts with standard excavation, masonry, and installation stages.',
    activities: SAMPLE_ERA_PIPE_RECORDS.map(r => ({ ...r, activityType: '14', activityName: 'RCP Pipe Construction', unit: 'No.' }))
  },
  {
    id: 'tpl_standard_bridges',
    name: 'Major River Bridges Package',
    description: 'Pre-fills major river bridges (Dermi, Chiri, Nansebo, Wabe) with foundation, abutment, and girder stages.',
    activities: SAMPLE_ERA_BRIDGE_RECORDS.map(r => ({ ...r, activityType: '17', activityName: 'Bridge Construction', unit: 'No.' }))
  },
  {
    id: 'tpl_standard_culverts',
    name: 'Standard Box & Slab Culverts Package',
    description: 'Pre-fills standard RC box culverts and slab culverts along the project alignment.',
    activities: [
      ...SAMPLE_ERA_BOX_CULVERT_RECORDS.map(r => ({ ...r, activityType: '15', activityName: 'Box Culvert Construction', unit: 'No.' })),
      ...SAMPLE_ERA_SLAB_CULVERT_RECORDS.map(r => ({ ...r, activityType: '16', activityName: 'Slab Culvert Construction', unit: 'No.' }))
    ]
  }
];

export function getDefaultUnit(sectionId: string): string {
  if (['1', '2', '10', '11', '12'].includes(sectionId)) return 'km';
  if (['3.1', '3.2', '4', '5'].includes(sectionId)) return 'm³';
  if (['6', '7', '8', '9', '18'].includes(sectionId)) return 'm';
  if (sectionId === '13') return 'pcs';
  if (['14', '14.1', '14.2', '15', '16', '17'].includes(sectionId)) return 'No.';
  return 'km';
}

export function formatDisplayDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

export const ACTIVITY_TASK_STATUSES = ['Pending', 'In Progress', 'Completed', 'Delayed'] as const;

export function getEffectiveTaskStatus(act: DailyActivityRecord): string {
  if (act.status === 'Completed' || act.status === 'Complete' || act.isComplete) {
    return 'Completed';
  }
  if (act.status === 'In Progress' || act.qcStatus === 'In Progress') {
    return 'In Progress';
  }
  if (act.status === 'Delayed' || act.qcStatus === 'Delayed' || act.qcStatus === 'Rejected') {
    return 'Delayed';
  }
  if (act.status === 'Pending' || act.qcStatus === 'Pending') {
    return 'Pending';
  }
  return 'Pending';
}

export function matchesActivityStatusFilter(act: DailyActivityRecord, filterValue: string): boolean {
  if (!filterValue || filterValue === 'ALL') return true;
  const effective = getEffectiveTaskStatus(act);
  if (filterValue === 'Completed') {
    return (
      effective === 'Completed' ||
      Boolean(act.isComplete) ||
      act.status === 'Completed' ||
      act.status === 'Complete' ||
      act.qcStatus === 'Completed'
    );
  }
  if (filterValue === 'In Progress') {
    return effective === 'In Progress' || act.status === 'In Progress' || act.qcStatus === 'In Progress';
  }
  if (filterValue === 'Delayed') {
    return (
      effective === 'Delayed' ||
      act.status === 'Delayed' ||
      act.qcStatus === 'Delayed' ||
      act.qcStatus === 'Rejected'
    );
  }
  if (filterValue === 'Pending') {
    return effective === 'Pending' || (!act.isComplete && act.status === 'Pending');
  }
  return effective === filterValue || act.status === filterValue || act.qcStatus === filterValue;
}

export interface BoqVarianceInfo {
  hasBoq: boolean;
  boqItemName?: string;
  boqDesignQty?: number;
  boqUnit?: string;
  exceedsVariance: boolean;
  variancePct: number;
  warningMessage?: string;
}

export function checkBoqQuantityVariance(
  activityType: string,
  activityName: string,
  enteredQty: number,
  quantities?: QtyItem[]
): BoqVarianceInfo {
  if (!quantities || quantities.length === 0 || !enteredQty || enteredQty <= 0) {
    return { hasBoq: false, exceedsVariance: false, variancePct: 0 };
  }

  const matched = quantities.find(q => {
    const qName = q.name.toLowerCase();
    const aType = activityType.toLowerCase();
    const aName = (activityName || '').toLowerCase();

    if (aType === '1' || aName.includes('clearing')) return qName.includes('clearing') || qName.includes('site clearing');
    if (aType === '2' || aName.includes('road bed')) return qName.includes('excavation') || qName.includes('earthwork');
    if (aType === '3.1' || aName.includes('undercut excavation')) return qName.includes('common excavation') || qName.includes('rock excavation');
    if (aType === '3.2' || aType === '5' || aName.includes('embankment') || aName.includes('fill')) return qName.includes('embankment') || qName.includes('fill');
    if (aType === '4' || aName.includes('cut to spoil')) return qName.includes('common excavation') || qName.includes('rock excavation');
    if (aType === '6' || aName.includes('capping')) return qName.includes('capping');
    if (aType === '7' || aName.includes('subgrade')) return qName.includes('subgrade') || qName.includes('common excavation');
    if (aType === '8' || aName.includes('sub-base') || aName.includes('subbase')) return qName.includes('sub base') || qName.includes('sub-base') || qName.includes('subbase');
    if (aType === '9' || aName.includes('base course') || aName.includes('basecourse')) return qName.includes('base course') || qName.includes('basecourse');
    if (aType === '10' || aName.includes('prime')) return qName.includes('prime');
    if (aType === '11' || aName.includes('ac') || aName.includes('asphalt')) return qName.includes('asphalt');
    if (aType === '14' || aName.includes('pipe')) return qName.includes('pipe culvert') || qName.includes('pipe');
    if (aType === '15' || aName.includes('box culvert')) return qName.includes('box culvert');
    if (aType === '16' || aName.includes('slab culvert')) return qName.includes('slab culvert');
    if (aType === '17' || aName.includes('bridge')) return qName.includes('bridge');
    if (aType === '18' || aName.includes('ditch')) return qName.includes('retaining wall') || qName.includes('drainage') || qName.includes('ditch');
    return qName.includes(aName) || aName.includes(qName);
  });

  if (!matched || !matched.design || matched.design <= 0) {
    return { hasBoq: false, exceedsVariance: false, variancePct: 0 };
  }

  const variancePct = ((enteredQty - matched.design) / matched.design) * 100;
  const exceedsVariance = variancePct > 20;

  return {
    hasBoq: true,
    boqItemName: matched.name,
    boqDesignQty: matched.design,
    boqUnit: matched.unit || '',
    exceedsVariance,
    variancePct: Number(variancePct.toFixed(1)),
    warningMessage: exceedsVariance
      ? `Actual Quantity (${enteredQty}) exceeds BOQ Quantity (${matched.design} ${matched.unit || ''}) by ${variancePct.toFixed(1)}% (exceeds allowable 20% variance threshold).`
      : undefined
  };
}

export const WORK_SECTIONS: WorkRegisterSectionDef[] = [
  { id: '1', name: 'Clearing and Grubbing', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Progress', 'Daily Executed (km)', 'Net Daily Executed (km)'] },
  { id: '2', name: 'Road bed', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Progress', 'Daily Executed (km)', 'Net Daily Executed (km)'] },
  { id: '3.1', name: 'undercut Excavation', parent: '3', metrics: ['Description of Work', 'Station of Work', 'Side', 'Progress', 'Daily Executed(m³)', 'Daily Executed (km)'] },
  { id: '3.2', name: 'undercut Replacement Fill', parent: '3', metrics: ['Description of Work', 'Station of Work', 'Side', 'Layer Progress', 'Volume(m³)', 'Daily Executed (km)'] },
  { id: '4', name: 'Cut to Spoil/Stock', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Progress', 'Daily Executed(m³)', 'Net Daily Executed (km)'] },
  { id: '5', name: 'Embankment Construction', metrics: ['Description of Work', 'Station of Work', 'Side', 'Layer Progress', 'Volume(m³)', 'Net Daily Executed (km)'] },
  { id: '6', name: 'Capping layer', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Volume(m³)', 'Daily Executed (km)'] },
  { id: '7', name: 'Subgrade', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Daily Executed(m³)', 'Net Daily Executed (km)'] },
  { id: '8', name: 'Sub-Base', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Volume(m³)', 'Net Daily Executed (km)'] },
  { id: '9', name: 'Base course', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Volume(m³)', 'Net Daily Executed (km)'] },
  { id: '10', name: 'Prime and Tack Coat', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Daily Executed (km)', 'Daily Executed (km)'] },
  { id: '11', name: 'AC', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Daily Executed (km)', 'Daily Executed (km)'] },
  { id: '12', name: 'Shoulder DBST', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed (m)', 'Daily Executed (km)', 'Daily Executed (km)'] },
  { id: '13', name: 'RCP Production', metrics: ['Description of Work', 'Station of Work', 'This day', 'Previous', 'To date'] },
  { id: '18', name: 'Ditch Construction', metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Executed Stretch (m)', 'Volume(m³)', 'Net Daily Executed (km)'] },
  { id: '14', name: 'RCP Pipe Construction', isSpecial: true, metrics: [] },
  { id: '15', name: 'Box Culvert Construction', isSpecial: true, metrics: [] },
  { id: '16', name: 'Slab Culvert Construction', isSpecial: true, metrics: [] },
  { id: '17', name: 'Bridge Construction', isSpecial: true, metrics: [] }
];

export function deduplicateSections(list: WorkRegisterSectionDef[]): WorkRegisterSectionDef[] {
  const seen = new Set<string>();
  return list.filter(item => {
    if (!item || !item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function loadActiveSectionsForProject(projectId: string): WorkRegisterSectionDef[] {
  try {
    const stored = localStorage.getItem(`era_active_sections_${projectId}`);
    const migratedKey = `era_sections_v18_migrated_${projectId}`;
    if (stored) {
      const parsed = deduplicateSections(JSON.parse(stored));
      const isAlreadyMigrated = localStorage.getItem(migratedKey) === '1';
      const hasLegacySubIds = parsed.some(s => s.id === '14.1' || s.id === '14.2');
      if (hasLegacySubIds || (!isAlreadyMigrated && (!parsed.some(s => s.id === '15' && s.name.includes('Box')) || !parsed.some(s => s.id === '16' && s.name.includes('Slab')) || !parsed.some(s => s.id === '17') || !parsed.some(s => s.id === '18')))) {
        localStorage.setItem(`era_active_sections_${projectId}`, JSON.stringify(WORK_SECTIONS));
        localStorage.setItem(migratedKey, '1');
        return WORK_SECTIONS;
      }
      if (!isAlreadyMigrated) {
        localStorage.setItem(migratedKey, '1');
      }
      localStorage.setItem(`era_active_sections_${projectId}`, JSON.stringify(parsed));
      return parsed;
    }
    localStorage.setItem(migratedKey, '1');
  } catch {}
  return WORK_SECTIONS;
}

export const STANDSTILL_REASONS = [
  'Inclement Weather / Heavy Rain',
  'Mechanical Fleet Breakdown',
  'Material Shortage (Cement / Bitumen / Fuel)',
  'Right-of-Way (ROW) / Land Dispute Access Halt',
  'Public Holiday / Scheduled Sunday Rest Day',
  'Safety Standstill / Security Restriction',
  'Other / Custom Reason'
];

export const PRESET_MATERIALS = [
  'Portland Cement (42.5N Grade)',
  'Rebar High-Yield Steel (Fe-500)',
  'Crushed Base Aggregate (0-31.5mm)',
  'Natural River Sand (Masonry)',
  'Asphalt Bitumen (60/70 Penetration)',
  'Concrete Drainage Pipes (Ø1000mm)',
  'Diesel Fuel (Gasoline / Gasoil)',
  'Subbase Material (GAB/GS)'
];

type ProductionColKey =
  | 'facilityName'
  | 'itemProduced'
  | 'unit'
  | 'targetOutput'
  | 'actualOutput'
  | 'previousCumulative'
  | 'cumulativeToDate'
  | 'logisticsLink'
  | 'operatingHours'
  | 'remarks';

const DEFAULT_PRODUCTION_COL_WIDTHS: Record<ProductionColKey, number> = {
  facilityName: 200,
  itemProduced: 200,
  unit: 76,
  targetOutput: 88,
  actualOutput: 96,
  previousCumulative: 104,
  cumulativeToDate: 118,
  logisticsLink: 210,
  operatingHours: 76,
  remarks: 160
};

const PRODUCTION_COL_META: Array<{ key: ProductionColKey; label: string; min: number; max: number }> = [
  { key: 'facilityName', label: 'Facility / Plant Name', min: 110, max: 460 },
  { key: 'itemProduced', label: 'Material / Item', min: 110, max: 460 },
  { key: 'unit', label: 'Unit', min: 56, max: 160 },
  { key: 'targetOutput', label: 'Target', min: 64, max: 200 },
  { key: 'actualOutput', label: 'Actual Today', min: 72, max: 220 },
  { key: 'previousCumulative', label: 'Previous Total', min: 76, max: 240 },
  { key: 'cumulativeToDate', label: 'Cumulative To Date', min: 88, max: 260 },
  { key: 'logisticsLink', label: 'Logistics & Resources Link', min: 140, max: 460 },
  { key: 'operatingHours', label: 'Hours', min: 56, max: 160 },
  { key: 'remarks', label: 'Remarks', min: 96, max: 480 }
];

type WorkRegColKey =
  | 'section'
  | 'description'
  | 'station'
  | 'side'
  | 'unit'
  | 'dailyQty'
  | 'previousTotal'
  | 'dailyExecuted'
  | 'cumulative'
  | 'remarks'
  | 'status';

const DEFAULT_WORK_REG_COL_WIDTHS: Record<WorkRegColKey, number> = {
  section: 192,
  description: 240,
  station: 212,
  side: 68,
  unit: 80,
  dailyQty: 96,
  previousTotal: 104,
  dailyExecuted: 108,
  cumulative: 118,
  remarks: 160,
  status: 96
};

const WORK_REG_COL_META: Array<{ key: WorkRegColKey; label: string; min: number; max: number }> = [
  { key: 'section', label: 'Activity Section', min: 110, max: 420 },
  { key: 'description', label: 'Description of Work', min: 120, max: 520 },
  { key: 'station', label: 'Station (From – To)', min: 164, max: 360 },
  { key: 'side', label: 'Side', min: 52, max: 140 },
  { key: 'unit', label: 'Unit', min: 60, max: 160 },
  { key: 'dailyQty', label: 'Daily Qty', min: 68, max: 200 },
  { key: 'previousTotal', label: 'Previous Total', min: 76, max: 220 },
  { key: 'dailyExecuted', label: 'Daily Executed', min: 76, max: 220 },
  { key: 'cumulative', label: 'Cumulative (To Date)', min: 88, max: 240 },
  { key: 'remarks', label: 'Remarks & Observations', min: 96, max: 480 },
  { key: 'status', label: 'Status', min: 76, max: 200 }
];

function normalizeWorkRegColWidths(stored: Partial<Record<WorkRegColKey, number>>): Record<WorkRegColKey, number> {
  const merged = { ...DEFAULT_WORK_REG_COL_WIDTHS, ...stored };
  WORK_REG_COL_META.forEach(meta => {
    const val = Number(merged[meta.key]);
    merged[meta.key] = Number.isFinite(val)
      ? Math.round(Math.min(meta.max, Math.max(meta.min, val)))
      : DEFAULT_WORK_REG_COL_WIDTHS[meta.key];
  });
  return merged;
}


function toLocalDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) return JSON.parse(stored) as T;
  } catch {}
  return fallback;
}

function hydrateDayFieldsFromProject(proj: Project, dateStr: string) {
  const explicitLog: Partial<DailySiteLogEntry> | undefined = proj.dailySiteLogs?.[dateStr];
  const dayActs = (Array.isArray(proj.dailyActivities) ? proj.dailyActivities : []).filter(a => a.date === dateStr);

  // Resolve Daily Notes
  const actNotes = dayActs.map(a => (a.dailyNotes || '').trim()).filter(Boolean).join('\n');
  let dailyNotes = '';
  if (explicitLog && typeof explicitLog.dailyNotes === 'string') {
    dailyNotes = explicitLog.dailyNotes;
  } else if (actNotes) {
    dailyNotes = actNotes;
  } else {
    dailyNotes = readLocalJson<string>(`era_daily_notes_${proj.id}_${dateStr}`, '');
  }

  // Resolve Daily Km Accomplishment
  let dailyKmAccomplishment = '';
  if (
    explicitLog &&
    typeof explicitLog.dailyKmAccomplishment === 'number' &&
    Number.isFinite(explicitLog.dailyKmAccomplishment) &&
    explicitLog.dailyKmAccomplishment >= 0
  ) {
    dailyKmAccomplishment = String(explicitLog.dailyKmAccomplishment);
  } else {
    const storedKm = readLocalJson<string>(`era_daily_km_${proj.id}_${dateStr}`, '');
    dailyKmAccomplishment = typeof storedKm === 'string' ? storedKm : '';
  }

  // Resolve Labor Summary
  let laborSummary: DailyActivityLaborItem[] = [];
  if (explicitLog && Array.isArray(explicitLog.laborSummary) && explicitLog.laborSummary.length > 0) {
    laborSummary = explicitLog.laborSummary.map(l => ({ category: l.category, count: Number(l.count) || 0 }));
  } else {
    const actLaborMap = new Map<string, number>();
    dayActs.forEach(a => {
      (a.laborSummary || []).forEach(l => {
        if (l?.category) {
          actLaborMap.set(l.category, (actLaborMap.get(l.category) || 0) + (Number(l.count) || 0));
        }
      });
    });
    if (actLaborMap.size > 0) {
      const defaults = createDefaultLaborSummary();
      const extra = Array.from(actLaborMap.entries())
        .filter(([cat]) => !defaults.some(d => d.category === cat))
        .map(([category, count]) => ({ category, count }));
      laborSummary = [
        ...defaults.map(d => ({ category: d.category, count: actLaborMap.get(d.category) || 0 })),
        ...extra
      ];
    } else {
      laborSummary = readLocalJson<DailyActivityLaborItem[]>(
        `era_labor_${proj.id}_${dateStr}`,
        createDefaultLaborSummary()
      );
    }
  }

  const weather = explicitLog?.weather || dayActs[0]?.weatherCondition || 'Sunny';
  const shift = explicitLog?.shift || dayActs[0]?.shift || 'Day Shift (Standard)';
  const isNoWorkDay = explicitLog?.isNoWorkDay !== undefined
    ? Boolean(explicitLog.isNoWorkDay)
    : readLocalJson<boolean>(`era_no_work_${proj.id}_${dateStr}`, false);
  const noWorkReason = explicitLog?.noWorkReason || readLocalJson<string>(`era_no_work_reason_${proj.id}_${dateStr}`, STANDSTILL_REASONS[0]);
  const noWorkNotes = explicitLog?.noWorkNotes !== undefined
    ? explicitLog.noWorkNotes
    : readLocalJson<string>(`era_no_work_notes_${proj.id}_${dateStr}`, '');

  const logisticsCtx = resolveLogisticsProductionContext(proj, dateStr);
  let productionList: DailyProductionItem[];
  if (explicitLog?.productionList && Array.isArray(explicitLog.productionList)) {
    productionList = reconcileProductionListWithLogistics(explicitLog.productionList, proj, dateStr);
  } else if (logisticsCtx.productionItems.length > 0) {
    productionList = buildProductionListFromLogistics(proj, dateStr);
  } else {
    productionList = readLocalJson<DailyProductionItem[]>(
      `era_production_${proj.id}_${dateStr}`,
      createDefaultProductionList()
    );
  }

  let equipmentFleet: EquipmentFleetItem[];
  if (explicitLog?.equipmentFleet && Array.isArray(explicitLog.equipmentFleet)) {
    equipmentFleet = explicitLog.equipmentFleet;
  } else {
    const storedEq = readLocalJson<EquipmentFleetItem[] | null>(`era_equipment_${proj.id}_${dateStr}`, null);
    if (storedEq) {
      equipmentFleet = storedEq;
    } else {
      const actEq: EquipmentFleetItem[] = [];
      dayActs.forEach(a => {
        (a.equipmentList || []).forEach((eq, idx) => {
          const cnt = Number(eq.count) || 1;
          const isOp = eq.status === 'Operating';
          const isSt = eq.status === 'Standby';
          const isBr = eq.status === 'Breakdown';
          const isMa = eq.status === 'Maintenance';
          const actLoc = a.pipeLocation || a.boxCulvertLocation || a.slabCulvertLocation || a.bridgeLocation || (a.startStationKm && a.endStationKm && a.startStationKm !== a.endStationKm ? `${a.startStationKm} - ${a.endStationKm}` : (a.startStationKm || a.endStationKm || ''));
          actEq.push({
            id: eq.id || `${a.id}_eq_${idx}`,
            name: eq.name,
            typeCapacity: a.activityName || `Sec ${a.activityType}`,
            operatingCount: Number(eq.operatingCount) || (isOp ? cnt : 0),
            standbyCount: Number(eq.standbyCount) || (isSt ? cnt : 0),
            breakdownCount: Number(eq.breakdownCount) || (isBr ? cnt : 0),
            maintenanceCount: Number(eq.maintenanceCount) || (isMa ? cnt : 0),
            workingHours: Number(a.workingHours) || 8,
            remarks: actLoc ? `Stn ${actLoc}` : 'Site assignment',
            activityId: a.id,
            activitySectionId: a.activityType,
            activityName: a.activityName || `Sec ${a.activityType}`,
            locationStation: actLoc || undefined
          });
        });
      });
      equipmentFleet = actEq.length > 0 ? actEq : createDefaultEquipmentFleet();
    }
  }

  const materialsList = explicitLog?.materialsList && Array.isArray(explicitLog.materialsList)
    ? explicitLog.materialsList
    : readLocalJson<DailyMaterialItem[]>(`era_materials_${proj.id}_${dateStr}`, createDefaultMaterialsList());

  const siteChallenges = explicitLog?.siteChallenges && Array.isArray(explicitLog.siteChallenges)
    ? explicitLog.siteChallenges
    : readLocalJson<string[]>(`era_challenges_${proj.id}_${dateStr}`, createDefaultSiteChallenges());

  const tomorrowPlans = explicitLog?.tomorrowPlans && Array.isArray(explicitLog.tomorrowPlans)
    ? explicitLog.tomorrowPlans
    : readLocalJson<DailyTomorrowPlanItem[]>(`era_plans_${proj.id}_${dateStr}`, createDefaultTomorrowPlans());

  const idleEquipmentList = explicitLog?.idleEquipmentList && Array.isArray(explicitLog.idleEquipmentList)
    ? explicitLog.idleEquipmentList
    : readLocalJson<DailyIdleEquipmentRecord[]>(`era_idle_equip_${proj.id}_${dateStr}`, []);

  const safetyIncidents = explicitLog?.safetyIncidents && Array.isArray(explicitLog.safetyIncidents)
    ? explicitLog.safetyIncidents
    : readLocalJson<DailySafetyIncidentRecord[]>(`era_safety_incidents_${proj.id}_${dateStr}`, []);

  const storedToolbox = readLocalJson<{
    conducted?: boolean;
    topic?: string;
    attendees?: number;
    checklistNote?: string;
  }>(`era_toolbox_${proj.id}_${dateStr}`, {});

  const toolboxTalkConducted = explicitLog?.toolboxTalkConducted !== undefined
    ? Boolean(explicitLog.toolboxTalkConducted)
    : Boolean(storedToolbox.conducted);

  const toolboxTalkTopic = explicitLog?.toolboxTalkTopic !== undefined
    ? explicitLog.toolboxTalkTopic
    : (storedToolbox.topic || '');

  const toolboxAttendees = explicitLog?.toolboxAttendees !== undefined
    ? Number(explicitLog.toolboxAttendees) || 0
    : (Number(storedToolbox.attendees) || 0);

  const safetyChecklistNote = explicitLog?.safetyChecklistNote !== undefined
    ? explicitLog.safetyChecklistNote
    : (storedToolbox.checklistNote || '');

  return {
    dailyNotes,
    dailyKmAccomplishment,
    laborSummary,
    weather,
    shift,
    isNoWorkDay,
    noWorkReason,
    noWorkNotes,
    productionList,
    equipmentFleet,
    idleEquipmentList,
    materialsList,
    siteChallenges,
    tomorrowPlans,
    safetyIncidents,
    toolboxTalkConducted,
    toolboxTalkTopic,
    toolboxAttendees,
    safetyChecklistNote,
    updatedAt: explicitLog?.updatedAt || null
  };
}

export default function DailyActivitiesView({
  project,
  allProjects = [],
  onUpdateProject,
  isReadonly = false,
  currentUserObj = null,
}: DailyActivitiesViewProps) {
  // Activities state (local reactive copy synced from props when clean so rapid typing/row adds never drop or lag)
  const [activities, setActivities] = useState<DailyActivityRecord[]>(() =>
    Array.isArray(project.dailyActivities) ? project.dailyActivities : []
  );

  // View States
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateStr());
  const [summaryTargetMonth, setSummaryTargetMonth] = useState<string>(() =>
    toLocalDateStr().slice(0, 7)
  );
  const dailyKmInputRef = useRef<HTMLInputElement | null>(null);
  const initialHydration = useMemo(() => hydrateDayFieldsFromProject(project, selectedDate), []);

  useEffect(() => {
    if (selectedDate && selectedDate.length >= 7) {
      setSummaryTargetMonth(selectedDate.slice(0, 7));
    }
  }, [selectedDate]);

  const [weather, setWeather] = useState<string>(initialHydration.weather);
  const [shift, setShift] = useState<string>(initialHydration.shift);
  const [dailyNotes, setDailyNotes] = useState<string>(initialHydration.dailyNotes);
  const [dailyKmAccomplishment, setDailyKmAccomplishment] = useState<string>(initialHydration.dailyKmAccomplishment);
  const [laborSummary, setLaborSummary] = useState<DailyActivityLaborItem[]>(initialHydration.laborSummary);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialHydration.updatedAt);

  const [activeTab, setActiveTab] = useState<'register' | 'resources' | 'safety' | 'challenges' | 'summary' | 'all'>('register');
  const [showActiveOnly, setShowActiveOnly] = useState(true);
  const [confirmActionKey, setConfirmActionKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [workRegisterActivityFilter, setWorkRegisterActivityFilter] = useState<string>('ALL');
  const [workRegisterStatusFilter, setWorkRegisterStatusFilter] = useState<string>('ALL');
  const [showPartyEditor, setShowPartyEditor] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((type: 'success' | 'warning', text: string, durationMs = 3600) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedbackNotice({ type, text });
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackNotice(null);
      feedbackTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, []);

  // Quick Log Modal States
  const [isQuickLogModalOpen, setIsQuickLogModalOpen] = useState(false);
  const [quickLogDate, setQuickLogDate] = useState<string>(selectedDate);
  const [quickLogSectionId, setQuickLogSectionId] = useState<string>('1');
  const [quickLogDesc, setQuickLogDesc] = useState<string>('');
  const [quickLogStationFrom, setQuickLogStationFrom] = useState<string>('');
  const [quickLogStationTo, setQuickLogStationTo] = useState<string>('');
  const [quickLogSide, setQuickLogSide] = useState<string>('Full Width');
  const [quickLogQty, setQuickLogQty] = useState<string>('');
  const [quickLogUnit, setQuickLogUnit] = useState<string>('km');
  const [quickLogStage, setQuickLogStage] = useState<string>('');
  const [quickLogStagePct, setQuickLogStagePct] = useState<string>('');
  const [quickLogStationMode, setQuickLogStationMode] = useState<'existing' | 'new'>('existing');
  const [quickLogStatus, setQuickLogStatus] = useState<'Pending' | 'In Progress' | 'Completed' | 'Delayed'>('In Progress');
  const [quickLogError, setQuickLogError] = useState<string | null>(null);

  // Inline Quick-Add Strip States (Work Register)
  const [inlineQuickSectionId, setInlineQuickSectionId] = useState<string>('1');
  const lastRoadworkSectionIdRef = useRef<string>('1');
  const [inlineQuickDesc, setInlineQuickDesc] = useState<string>('');
  const [inlineQuickFrom, setInlineQuickFrom] = useState<string>('');
  const [inlineQuickTo, setInlineQuickTo] = useState<string>('');
  const [inlineQuickQty, setInlineQuickQty] = useState<string>('');
  const [inlineQuickStage, setInlineQuickStage] = useState<string>('');
  const [inlineQuickStagePct, setInlineQuickStagePct] = useState<string>('');
  const [inlineQuickStationMode, setInlineQuickStationMode] = useState<'existing' | 'new'>('existing');
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  // Real-time Sync Status: 'saved' | 'saving' | 'idle'
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('saved');
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasPendingDirtyRef = useRef<boolean>(false);
  const pendingActionDescRef = useRef<string>('Synchronized Daily Site Log & Notes');
  const pendingActivitiesRef = useRef<DailyActivityRecord[] | undefined>(undefined);
  const lastLocalCommitAtRef = useRef<string>('');
  const lastHydratedKeyRef = useRef<string>(`${project.id}_${selectedDate}_${initialHydration.updatedAt || ''}`);

  // Print Specific Day Modal States
  const [isPrintSpecificDayOpen, setIsPrintSpecificDayOpen] = useState(false);
  const [printTargetDate, setPrintTargetDate] = useState(selectedDate);

  // Bulk Edit Mode States
  const [isBulkEditMode, setIsBulkEditMode] = useState(false);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [bulkStatusValue, setBulkStatusValue] = useState<string>('Completed');
  const [bulkSideValue, setBulkSideValue] = useState<string>('Full Width');
  const [bulkUnitValue, setBulkUnitValue] = useState<string>('km');
  const [bulkQuantityValue, setBulkQuantityValue] = useState<string>('');

  const workRegScrollRef = useRef<HTMLDivElement | null>(null);
  const laborScrollRef = useRef<HTMLDivElement | null>(null);
  const idleEqScrollRef = useRef<HTMLDivElement | null>(null);
  const materialsScrollRef = useRef<HTMLDivElement | null>(null);
  const productionScrollRef = useRef<HTMLDivElement | null>(null);
  const safetyScrollRef = useRef<HTMLDivElement | null>(null);

  // Fit boxes horizontally at normal zoom; enable horizontal scrolling when zoomed in (browser or pinch zoom) or on phone screens
  const [isViewZoomed, setIsViewZoomed] = useState(false);
  const baselineDprRef = useRef<number>(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

  useEffect(() => {
    const updateZoomState = () => {
      const currentDpr = window.devicePixelRatio || 1;
      if (currentDpr < baselineDprRef.current) {
        baselineDprRef.current = currentDpr;
      }
      const dprRatio = baselineDprRef.current > 0 ? currentDpr / baselineDprRef.current : 1;
      const pinchScale = window.visualViewport?.scale ?? 1;
      const isPhoneWidth = window.innerWidth < 640;
      setIsViewZoomed(dprRatio > 1.06 || pinchScale > 1.03 || isPhoneWidth);
    };

    updateZoomState();
    window.addEventListener('resize', updateZoomState);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateZoomState);
    return () => {
      window.removeEventListener('resize', updateZoomState);
      vv?.removeEventListener('resize', updateZoomState);
    };
  }, []);

  // Activity Templates State
  const [templates, setTemplates] = useState<ActivityTemplate[]>(() => {
    try {
      const stored = localStorage.getItem(`era_activity_templates_${project.id}`);
      if (stored) return JSON.parse(stored);
    } catch {}
    return DEFAULT_ACTIVITY_TEMPLATES;
  });
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateDesc, setNewTemplateDesc] = useState('');

  // Dynamic Activity Sections List (Allows deleting from activities and re-adding)
  const [sections, setSections] = useState<WorkRegisterSectionDef[]>(() => loadActiveSectionsForProject(project.id));

  useEffect(() => {
    setSections(loadActiveSectionsForProject(project.id));
  }, [project.id]);

  // Structure Views Visibility (Hide / Show) — collapsed by default so empty culvert/bridge tables never clutter the Work Log
  const [hiddenStructureViews, setHiddenStructureViews] = useState<{
    pipe: boolean;
    box: boolean;
    slab: boolean;
    bridge: boolean;
  }>(() => {
    try {
      const stored = localStorage.getItem(`era_hidden_structures_v2_${project.id}`);
      if (stored) return JSON.parse(stored);
    } catch {}
    return { pipe: true, box: true, slab: true, bridge: true };
  });

  const toggleStructureVisibility = (type: 'pipe' | 'box' | 'slab' | 'bridge') => {
    setHiddenStructureViews(prev => {
      const updated = { ...prev, [type]: !prev[type] };
      try {
        localStorage.setItem(`era_hidden_structures_v2_${project.id}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const expandStructureView = useCallback((type: SubTableKey) => {
    setHiddenStructureViews(prev => {
      if (!prev[type]) return prev;
      const updated = { ...prev, [type]: false };
      try {
        localStorage.setItem(`era_hidden_structures_v2_${project.id}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, [project.id]);

  const toggleAllStructuresVisibility = (hideAll: boolean) => {
    const updated = { pipe: hideAll, box: hideAll, slab: hideAll, bridge: hideAll };
    setHiddenStructureViews(updated);
    try {
      localStorage.setItem(`era_hidden_structures_v2_${project.id}`, JSON.stringify(updated));
    } catch {}
  };

  // Modal States
  const [isResourceModalOpen, setIsResourceModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<DailyActivityRecord | null>(null);
  const [modalEquipPlate, setModalEquipPlate] = useState('');
  const [modalEquipSubActivity, setModalEquipSubActivity] = useState('');
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(false);
  const [newSectionCode, setNewSectionCode] = useState('');
  const [newSectionName, setNewSectionName] = useState('');

  // Reset transient filters, selections, and open dialogs when switching projects
  useEffect(() => {
    setActiveTab('register');
    setSearchQuery('');
    setWorkRegisterActivityFilter('ALL');
    setWorkRegisterStatusFilter('ALL');
    setIsBulkEditMode(false);
    setSelectedRowIds([]);
    setConfirmActionKey(null);
    setEditingActivity(null);
    setIsResourceModalOpen(false);
    setIsAddSectionOpen(false);
    setIsTemplateModalOpen(false);
    setIsPrintSpecificDayOpen(false);
    setIsQuickLogModalOpen(false);
    setIsHeaderMenuOpen(false);
  }, [project.id]);

  // Track last selected roadwork section for Quick-Add mode switcher
  useEffect(() => {
    if (!['14', '15', '16', '17', '14.1', '14.2'].includes(inlineQuickSectionId)) {
      lastRoadworkSectionIdRef.current = inlineQuickSectionId;
    }
  }, [inlineQuickSectionId]);

  // Close header Tools & Export menu on outside click
  useEffect(() => {
    if (!isHeaderMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setIsHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isHeaderMenuOpen]);

  // Close topmost open modal or menu on Escape key
  useEffect(() => {
    const anyModalOpen =
      isQuickLogModalOpen ||
      isResourceModalOpen ||
      isAddSectionOpen ||
      isTemplateModalOpen ||
      isPrintSpecificDayOpen ||
      isHeaderMenuOpen;
    if (!anyModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isHeaderMenuOpen) setIsHeaderMenuOpen(false);
      else if (isQuickLogModalOpen) setIsQuickLogModalOpen(false);
      else if (isResourceModalOpen) setIsResourceModalOpen(false);
      else if (isAddSectionOpen) setIsAddSectionOpen(false);
      else if (isTemplateModalOpen) setIsTemplateModalOpen(false);
      else if (isPrintSpecificDayOpen) setIsPrintSpecificDayOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isQuickLogModalOpen,
    isResourceModalOpen,
    isAddSectionOpen,
    isTemplateModalOpen,
    isPrintSpecificDayOpen,
    isHeaderMenuOpen
  ]);

  // Standstill / No Work Day State
  const [isNoWorkDay, setIsNoWorkDay] = useState<boolean>(initialHydration.isNoWorkDay);
  const [noWorkReason, setNoWorkReason] = useState<string>(initialHydration.noWorkReason);
  const [noWorkNotes, setNoWorkNotes] = useState<string>(initialHydration.noWorkNotes);

  // Production Table State & Column Width Arrangement
  const [productionList, setProductionList] = useState<DailyProductionItem[]>(initialHydration.productionList);
  const [prodColWidths, setProdColWidths] = useState<Record<ProductionColKey, number>>(() => ({
    ...DEFAULT_PRODUCTION_COL_WIDTHS,
    ...readLocalJson<Partial<Record<ProductionColKey, number>>>(`era_prod_col_widths_${project.id}`, {})
  }));
  const [resizingProdCol, setResizingProdCol] = useState<ProductionColKey | null>(null);
  const prodResizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setProdColWidths({
      ...DEFAULT_PRODUCTION_COL_WIDTHS,
      ...readLocalJson<Partial<Record<ProductionColKey, number>>>(`era_prod_col_widths_${project.id}`, {})
    });
  }, [project.id]);

  useEffect(() => {
    try {
      localStorage.setItem(`era_prod_col_widths_${project.id}`, JSON.stringify(prodColWidths));
    } catch {}
  }, [prodColWidths, project.id]);

  useEffect(() => {
    return () => {
      prodResizeCleanupRef.current?.();
    };
  }, []);

  const updateProdColWidth = useCallback((colKey: ProductionColKey, nextWidth: number) => {
    const meta = PRODUCTION_COL_META.find(m => m.key === colKey);
    const minW = meta?.min ?? 60;
    const maxW = meta?.max ?? 480;
    const clamped = Math.round(Math.min(maxW, Math.max(minW, nextWidth)));
    setProdColWidths(prev => (prev[colKey] === clamped ? prev : { ...prev, [colKey]: clamped }));
  }, []);

  const startProdColResize = useCallback((colKey: ProductionColKey, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    prodResizeCleanupRef.current?.();

    const startX = e.clientX;
    const initialWidth = prodColWidths[colKey] || DEFAULT_PRODUCTION_COL_WIDTHS[colKey];
    const meta = PRODUCTION_COL_META.find(m => m.key === colKey);
    const minW = meta?.min ?? 60;
    const maxW = meta?.max ?? 480;

    setResizingProdCol(colKey);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const clamped = Math.round(Math.min(maxW, Math.max(minW, initialWidth + deltaX)));
      setProdColWidths(prev => (prev[colKey] === clamped ? prev : { ...prev, [colKey]: clamped }));
    };

    const onMouseUp = () => {
      setResizingProdCol(null);
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      prodResizeCleanupRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    prodResizeCleanupRef.current = cleanup;
  }, [prodColWidths]);

  const totalProdTableWidth = useMemo(() => {
    const dataSum = PRODUCTION_COL_META.reduce((sum, col) => sum + (prodColWidths[col.key] || DEFAULT_PRODUCTION_COL_WIDTHS[col.key]), 0);
    return dataSum + (!isReadonly ? 48 : 0);
  }, [prodColWidths, isReadonly]);

  // Work Register Table Column Width Arrangement State
  const [workRegColWidths, setWorkRegColWidths] = useState<Record<WorkRegColKey, number>>(() =>
    normalizeWorkRegColWidths(
      readLocalJson<Partial<Record<WorkRegColKey, number>>>(`era_work_reg_col_widths_${project.id}`, {})
    )
  );
  const [resizingRegCol, setResizingRegCol] = useState<WorkRegColKey | null>(null);
  const regResizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setWorkRegColWidths(
      normalizeWorkRegColWidths(
        readLocalJson<Partial<Record<WorkRegColKey, number>>>(`era_work_reg_col_widths_${project.id}`, {})
      )
    );
  }, [project.id]);

  useEffect(() => {
    try {
      localStorage.setItem(`era_work_reg_col_widths_${project.id}`, JSON.stringify(workRegColWidths));
    } catch {}
  }, [workRegColWidths, project.id]);

  useEffect(() => {
    return () => {
      regResizeCleanupRef.current?.();
    };
  }, []);

  const updateRegColWidth = useCallback((colKey: WorkRegColKey, nextWidth: number) => {
    const meta = WORK_REG_COL_META.find(m => m.key === colKey);
    const minW = meta?.min ?? 56;
    const maxW = meta?.max ?? 520;
    const clamped = Math.round(Math.min(maxW, Math.max(minW, nextWidth)));
    setWorkRegColWidths(prev => (prev[colKey] === clamped ? prev : { ...prev, [colKey]: clamped }));
  }, []);

  const startRegColResize = useCallback((colKey: WorkRegColKey, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    regResizeCleanupRef.current?.();

    const startX = e.clientX;
    const initialWidth = workRegColWidths[colKey] || DEFAULT_WORK_REG_COL_WIDTHS[colKey];
    const meta = WORK_REG_COL_META.find(m => m.key === colKey);
    const minW = meta?.min ?? 56;
    const maxW = meta?.max ?? 520;

    setResizingRegCol(colKey);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const clamped = Math.round(Math.min(maxW, Math.max(minW, initialWidth + deltaX)));
      setWorkRegColWidths(prev => (prev[colKey] === clamped ? prev : { ...prev, [colKey]: clamped }));
    };

    const onMouseUp = () => {
      setResizingRegCol(null);
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      regResizeCleanupRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    regResizeCleanupRef.current = cleanup;
  }, [workRegColWidths]);

  const totalWorkRegTableWidth = useMemo(() => {
    const dataSum = WORK_REG_COL_META.reduce((sum, col) => sum + (workRegColWidths[col.key] || DEFAULT_WORK_REG_COL_WIDTHS[col.key]), 0);
    return dataSum + (isBulkEditMode ? 40 : 0) + (!isReadonly ? 80 : 0);
  }, [workRegColWidths, isBulkEditMode, isReadonly]);


  // Equipment Fleet Deployment State (unique Plate Number master registry + daily status logs)
  const [equipmentRegistry, setEquipmentRegistry] = useState<SiteEquipmentRegistryItem[]>(() => {
    if (Array.isArray(project.equipmentRegistry)) return project.equipmentRegistry;
    return readLocalJson<SiteEquipmentRegistryItem[]>(`era_equip_registry_${project.id}`, []);
  });
  useEffect(() => {
    if (Array.isArray(project.equipmentRegistry)) {
      setEquipmentRegistry(project.equipmentRegistry);
    } else {
      setEquipmentRegistry(readLocalJson<SiteEquipmentRegistryItem[]>(`era_equip_registry_${project.id}`, []));
    }
  }, [project.id, project.equipmentRegistry]);

  const handleUpdateEquipmentRegistry = useCallback(
    (nextRegistry: SiteEquipmentRegistryItem[], note: string) => {
      setEquipmentRegistry(nextRegistry);
      try {
        localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(nextRegistry));
      } catch {}
      const mobSync = syncResourceMobilizationAvailabilityFromRegistry(project, nextRegistry);
      onUpdateProject({ equipmentRegistry: nextRegistry, ...mobSync }, note);
    },
    [project, onUpdateProject]
  );

  const [equipmentFleet, setEquipmentFleet] = useState<EquipmentFleetItem[]>(initialHydration.equipmentFleet);

  // Idle Equipment Register State
  const [idleEquipmentList, setIdleEquipmentList] = useState<DailyIdleEquipmentRecord[]>(initialHydration.idleEquipmentList);

  // Safety Incident Reporting & HSE Toolbox Talk State
  const [safetyIncidents, setSafetyIncidents] = useState<DailySafetyIncidentRecord[]>(initialHydration.safetyIncidents);
  const [toolboxTalkConducted, setToolboxTalkConducted] = useState<boolean>(initialHydration.toolboxTalkConducted);
  const [toolboxTalkTopic, setToolboxTalkTopic] = useState<string>(initialHydration.toolboxTalkTopic);
  const [toolboxAttendees, setToolboxAttendees] = useState<number>(initialHydration.toolboxAttendees);
  const [safetyChecklistNote, setSafetyChecklistNote] = useState<string>(initialHydration.safetyChecklistNote);

  // Materials Tracker
  const [materialsList, setMaterialsList] = useState<DailyMaterialItem[]>(initialHydration.materialsList);

  // Site Challenges & Obstructions
  const [siteChallenges, setSiteChallenges] = useState<string[]>(initialHydration.siteChallenges);

  // Tomorrow Work Plan
  const [tomorrowPlans, setTomorrowPlans] = useState<DailyTomorrowPlanItem[]>(initialHydration.tomorrowPlans);

  // Keep a mutable ref to latest values so debounced saves, date-switches, and unmount flushes never capture stale closures
  const latestStateRef = useRef({
    project,
    selectedDate,
    activities,
    weather,
    shift,
    dailyNotes,
    dailyKmAccomplishment,
    laborSummary,
    isNoWorkDay,
    noWorkReason,
    noWorkNotes,
    productionList,
    equipmentFleet,
    idleEquipmentList,
    safetyIncidents,
    toolboxTalkConducted,
    toolboxTalkTopic,
    toolboxAttendees,
    safetyChecklistNote,
    materialsList,
    siteChallenges,
    tomorrowPlans,
    currentUserObj,
    isReadonly
  });

  latestStateRef.current = {
    project,
    selectedDate,
    activities,
    weather,
    shift,
    dailyNotes,
    dailyKmAccomplishment,
    laborSummary,
    isNoWorkDay,
    noWorkReason,
    noWorkNotes,
    productionList,
    equipmentFleet,
    idleEquipmentList,
    safetyIncidents,
    toolboxTalkConducted,
    toolboxTalkTopic,
    toolboxAttendees,
    safetyChecklistNote,
    materialsList,
    siteChallenges,
    tomorrowPlans,
    currentUserObj,
    isReadonly
  };

  // Consultant label based on DB vs DBB
  const consultantRoleLabel = project.contractType === 'DBB'
    ? 'Supervision Consultant'
    : "Employer's Representative";

  const onUpdateProjectRef = useRef(onUpdateProject);
  onUpdateProjectRef.current = onUpdateProject;

  const lastActivitiesProjectIdRef = useRef<string>(project.id);
  useEffect(() => {
    const incoming = Array.isArray(project.dailyActivities) ? project.dailyActivities : [];
    if (lastActivitiesProjectIdRef.current !== project.id) {
      lastActivitiesProjectIdRef.current = project.id;
      hasPendingDirtyRef.current = false;
      pendingActivitiesRef.current = undefined;
      setActivities(incoming);
      latestStateRef.current.activities = incoming;
      return;
    }
    if (!hasPendingDirtyRef.current) {
      setActivities(incoming);
      latestStateRef.current.activities = incoming;
    }
  }, [project.id, project.dailyActivities]);

  const commitDailySync = useCallback((
    overrideState?: Partial<typeof latestStateRef.current>,
    overrideActivities?: DailyActivityRecord[],
    actionDesc = 'Synchronized Daily Site Log & Notes',
    extraProjectPatch?: Partial<Project>
  ) => {
    const s = { ...latestStateRef.current, ...(overrideState || {}) };
    if (s.isReadonly) {
      hasPendingDirtyRef.current = false;
      setSaveStatus('saved');
      return;
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    hasPendingDirtyRef.current = false;
    pendingActivitiesRef.current = undefined;

    const nowIso = new Date().toISOString();
    lastLocalCommitAtRef.current = nowIso;

    const rawDailyKm = (s.dailyKmAccomplishment || '').trim();
    const parsedDailyKm = rawDailyKm === '' ? undefined : Number(rawDailyKm);
    const validDailyKm =
      parsedDailyKm !== undefined && Number.isFinite(parsedDailyKm) && parsedDailyKm >= 0
        ? parsedDailyKm
        : undefined;

    const entry: DailySiteLogEntry = {
      date: s.selectedDate,
      weather: s.weather,
      shift: s.shift,
      dailyNotes: s.dailyNotes,
      ...(validDailyKm !== undefined ? { dailyKmAccomplishment: validDailyKm } : {}),
      isNoWorkDay: s.isNoWorkDay,
      noWorkReason: s.noWorkReason,
      noWorkNotes: s.noWorkNotes,
      laborSummary: (s.laborSummary || []).map(l => ({ category: l.category, count: Number(l.count) || 0 })),
      equipmentFleet: s.equipmentFleet || [],
      idleEquipmentList: s.idleEquipmentList || [],
      materialsList: s.materialsList || [],
      productionList: s.productionList || [],
      siteChallenges: s.siteChallenges || [],
      tomorrowPlans: s.tomorrowPlans || [],
      safetyIncidents: s.safetyIncidents || [],
      toolboxTalkConducted: Boolean(s.toolboxTalkConducted),
      toolboxTalkTopic: s.toolboxTalkTopic || '',
      toolboxAttendees: Number(s.toolboxAttendees) || 0,
      safetyChecklistNote: s.safetyChecklistNote || '',
      updatedAt: nowIso,
      updatedBy: s.currentUserObj?.username || s.currentUserObj?.fullName || 'Construction Manager'
    };

    const prevDayProductionList = s.project.dailySiteLogs?.[s.selectedDate]?.productionList || [];
    const logisticsSyncPatch = extraProjectPatch
      ? null
      : syncDailyProductionToLogistics(
          s.project,
          s.selectedDate,
          prevDayProductionList,
          s.productionList || [],
          s.currentUserObj?.email || s.currentUserObj?.username
        );

    const nextSiteLogs: Record<string, DailySiteLogEntry> = {
      ...(s.project.dailySiteLogs || {}),
      [s.selectedDate]: entry
    };

    const baseActivities = overrideActivities !== undefined ? overrideActivities : s.activities;
    const syncedActivities = baseActivities.map(act => {
      if (act.date === s.selectedDate) {
        return {
          ...act,
          weatherCondition: s.weather,
          shift: s.shift,
          dailyNotes: s.dailyNotes,
          updatedAt: act.updatedAt || nowIso
        };
      }
      return act;
    });

    onUpdateProjectRef.current(
      {
        dailyActivities: syncedActivities,
        dailySiteLogs: nextSiteLogs,
        ...(logisticsSyncPatch || {}),
        ...(extraProjectPatch || {})
      },
      actionDesc
    );

    broadcastDailyActivitiesSync(s.project.id, s.selectedDate, nowIso);
    lastHydratedKeyRef.current = `${s.project.id}_${s.selectedDate}_${nowIso}`;
    setLastSyncedAt(nowIso);
    setSaveStatus('saved');
  }, []);

  // Flush any pending unsaved changes cleanly ONLY on true unmount
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (hasPendingDirtyRef.current && !latestStateRef.current.isReadonly) {
        commitDailySync(undefined, pendingActivitiesRef.current, pendingActionDescRef.current);
      }
    };
  }, [commitDailySync]);

  // Schedule unified real-time sync for resource / Daily Notes / weather / shift changes
  const scheduleResourceSync = useCallback((
    partialState: Partial<typeof latestStateRef.current>,
    actionDesc: string,
    overrideActivities?: DailyActivityRecord[]
  ) => {
    // Update ref synchronously so fast typing followed immediately by Save or Tab Switch always sees latest values
    latestStateRef.current = { ...latestStateRef.current, ...partialState };
    if (latestStateRef.current.isReadonly) return;

    setSaveStatus('saving');
    hasPendingDirtyRef.current = true;
    pendingActionDescRef.current = actionDesc;
    if (overrideActivities !== undefined) {
      pendingActivitiesRef.current = overrideActivities;
    }

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      commitDailySync(undefined, pendingActivitiesRef.current, pendingActionDescRef.current);
    }, 450);
  }, [commitDailySync]);

  // Unified debounced save helper used by all Work Register activity mutations
  const triggerDebouncedSave = (updatedActivities: DailyActivityRecord[], actionDesc: string) => {
    setActivities(updatedActivities);
    scheduleResourceSync({ activities: updatedActivities }, actionDesc, updatedActivities);
  };

  // Explicit Save & Sync trigger for immediate commit into Comprehensive Analysis & Monthly Cumulative
  const handleSaveAndSyncNow = () => {
    if (isReadonly) return;
    commitDailySync(undefined, pendingActivitiesRef.current, `Saved Daily Site Log & Notes for ${selectedDate}`);
    showNotice(
      'success',
      `Daily report for ${selectedDate} saved and synced to Comprehensive Analysis & Monthly Cumulative.`,
      4000
    );
  };

  // Switch selected date while flushing pending edits from previous date first
  const handleSelectDate = (nextDate: string) => {
    if (!nextDate || nextDate === selectedDate) return;
    if (hasPendingDirtyRef.current && !latestStateRef.current.isReadonly) {
      commitDailySync(undefined, pendingActivitiesRef.current, 'Auto-saved Daily Site Log prior to date switch');
    }
    setSelectedDate(nextDate);
  };

  // Re-hydrate whenever project, selectedDate, or remote dailySiteLogs timestamp changes
  const remoteLogUpdatedAt = project.dailySiteLogs?.[selectedDate]?.updatedAt || '';
  useEffect(() => {
    const syncKey = `${project.id}_${selectedDate}_${remoteLogUpdatedAt}`;
    if (remoteLogUpdatedAt && remoteLogUpdatedAt === lastLocalCommitAtRef.current) {
      lastHydratedKeyRef.current = syncKey;
      return;
    }
    if (hasPendingDirtyRef.current && lastHydratedKeyRef.current === syncKey) {
      return;
    }

    const hydrated = hydrateDayFieldsFromProject(project, selectedDate);
    setDailyNotes(hydrated.dailyNotes);
    setDailyKmAccomplishment(hydrated.dailyKmAccomplishment);
    setLaborSummary(hydrated.laborSummary);
    setWeather(hydrated.weather);
    setShift(hydrated.shift);
    setIsNoWorkDay(hydrated.isNoWorkDay);
    setNoWorkReason(hydrated.noWorkReason);
    setNoWorkNotes(hydrated.noWorkNotes);
    setProductionList(hydrated.productionList);
    setEquipmentFleet(hydrated.equipmentFleet);
    setIdleEquipmentList(hydrated.idleEquipmentList);
    setMaterialsList(hydrated.materialsList);
    setSiteChallenges(hydrated.siteChallenges);
    setTomorrowPlans(hydrated.tomorrowPlans);
    setSafetyIncidents(hydrated.safetyIncidents);
    setToolboxTalkConducted(hydrated.toolboxTalkConducted);
    setToolboxTalkTopic(hydrated.toolboxTalkTopic);
    setToolboxAttendees(hydrated.toolboxAttendees);
    setSafetyChecklistNote(hydrated.safetyChecklistNote);
    setLastSyncedAt(hydrated.updatedAt);
    setSelectedRowIds([]);
    setPrintTargetDate(selectedDate);
    lastHydratedKeyRef.current = syncKey;
  }, [selectedDate, project.id, remoteLogUpdatedAt]);

  // Live Logistics & Resources Production Context for the active date/month
  const logisticsProductionContext = useMemo(
    () => resolveLogisticsProductionContext(project, selectedDate),
    [project, selectedDate]
  );

  const logisticsSignature = useMemo(
    () => JSON.stringify(
      logisticsProductionContext.allItems.map(m => [
        m.id,
        m.desc,
        m.scope,
        m.monthlyTarget,
        m.previousMonthTotal,
        m.thisMonth,
        m.totalToDate,
        m.availableStock,
        m.category
      ])
    ),
    [logisticsProductionContext.allItems]
  );

  // Reconcile Site & Industrial Production Table whenever Logistics & Resources values update
  useEffect(() => {
    if (hasPendingDirtyRef.current) return;
    const hasExplicit = Boolean(project.dailySiteLogs?.[selectedDate]?.productionList);
    const sourceList = hasExplicit
      ? project.dailySiteLogs![selectedDate].productionList
      : (logisticsProductionContext.productionItems.length > 0
          ? buildProductionListFromLogistics(project, selectedDate)
          : latestStateRef.current.productionList);
    const reconciled = reconcileProductionListWithLogistics(sourceList, project, selectedDate);
    if (JSON.stringify(reconciled) !== JSON.stringify(latestStateRef.current.productionList)) {
      setProductionList(reconciled);
    }
  }, [logisticsSignature, selectedDate, project.id]);

  // Persist local cache mirror per date (reclaim cleanly if quota tight)
  useEffect(() => {
    const entries: Array<[string, unknown]> = [
      [`era_daily_notes_${project.id}_${selectedDate}`, dailyNotes],
      [`era_daily_km_${project.id}_${selectedDate}`, dailyKmAccomplishment],
      [`era_labor_${project.id}_${selectedDate}`, laborSummary],
      [`era_no_work_${project.id}_${selectedDate}`, isNoWorkDay],
      [`era_no_work_reason_${project.id}_${selectedDate}`, noWorkReason],
      [`era_no_work_notes_${project.id}_${selectedDate}`, noWorkNotes],
      [`era_production_${project.id}_${selectedDate}`, productionList],
      [`era_equipment_${project.id}_${selectedDate}`, equipmentFleet],
      [`era_idle_equip_${project.id}_${selectedDate}`, idleEquipmentList],
      [`era_safety_incidents_${project.id}_${selectedDate}`, safetyIncidents],
      [`era_toolbox_${project.id}_${selectedDate}`, {
        conducted: toolboxTalkConducted,
        topic: toolboxTalkTopic,
        attendees: toolboxAttendees,
        checklistNote: safetyChecklistNote
      }],
      [`era_challenges_${project.id}_${selectedDate}`, siteChallenges],
      [`era_plans_${project.id}_${selectedDate}`, tomorrowPlans],
      [`era_active_sections_${project.id}`, sections],
    ];
    try {
      localStorage.removeItem(`era_materials_${project.id}_${selectedDate}`);
      for (const [k, v] of entries) {
        localStorage.setItem(k, JSON.stringify(v));
      }
    } catch {
      // Primary persistence lives in project.dailySiteLogs & Firestore; skip mirror on tight quota
    }
  }, [dailyNotes, dailyKmAccomplishment, laborSummary, isNoWorkDay, noWorkReason, noWorkNotes, productionList, equipmentFleet, idleEquipmentList, safetyIncidents, toolboxTalkConducted, toolboxTalkTopic, toolboxAttendees, safetyChecklistNote, siteChallenges, tomorrowPlans, sections, project.id, selectedDate]);

  // Navigate date with Previous/Next buttons
  const handleDateNav = (offset: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    dateObj.setDate(dateObj.getDate() + offset);
    const newY = dateObj.getFullYear();
    const newM = String(dateObj.getMonth() + 1).padStart(2, '0');
    const newD = String(dateObj.getDate()).padStart(2, '0');
    handleSelectDate(`${newY}-${newM}-${newD}`);
  };

  // Day's activities
  const currentActivities = useMemo(() => {
    return activities.filter(a => a.date === selectedDate);
  }, [activities, selectedDate]);

  // Recent dates that have recorded daily activities or daily site logs
  const loggedDatesSummary = useMemo(() => {
    const counts = new Map<string, number>();
    activities.forEach(a => {
      if (!a.date) return;
      counts.set(a.date, (counts.get(a.date) || 0) + 1);
    });
    if (project.dailySiteLogs) {
      Object.keys(project.dailySiteLogs).forEach(d => {
        if (!counts.has(d)) counts.set(d, 0);
      });
    }
    return Array.from(counts.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activities, project.dailySiteLogs]);

  // Summary aggregation
  const summaryStats = useMemo(() => {
    const activeEquipment = equipmentFleet.reduce((acc, eq) => acc + (Number(eq.operatingCount) || 0), 0);
    const standbyEquipment = equipmentFleet.reduce((acc, eq) => acc + (Number(eq.standbyCount) || 0), 0);
    const breakdownEquipment = equipmentFleet.reduce((acc, eq) => acc + (Number(eq.breakdownCount) || 0) + (Number(eq.maintenanceCount) || 0), 0);
    const registeredIdleUnits = idleEquipmentList.reduce((acc, eq) => acc + Math.max(1, Number(eq.quantity) || 1), 0);
    const totalIdleHours = idleEquipmentList.reduce(
      (acc, eq) => acc + ((Number(eq.idleHours) || 0) * Math.max(1, Number(eq.quantity) || 1)),
      0
    );
    const activeSectionsToday = new Set(currentActivities.map(a => a.activityType)).size;
    const totalPlantActual = productionList.reduce((acc, p) => acc + (Number(p.actualOutput) || 0), 0);
    const totalLaborCount = laborSummary.reduce((acc, l) => acc + (Number(l.count) || 0), 0);
    const totalMaterialUsed = materialsList.reduce((acc, m) => acc + (Number(m.used) || 0), 0);
    const totalMaterialReceived = materialsList.reduce((acc, m) => acc + (Number(m.received) || 0), 0);

    return {
      activeEquipment,
      standbyEquipment,
      breakdownEquipment,
      registeredIdleUnits,
      totalIdleHours,
      totalFleet: activeEquipment + standbyEquipment + breakdownEquipment,
      totalActivities: currentActivities.length,
      activeSectionsToday,
      totalProductionUnits: productionList.length,
      totalPlantActual,
      totalLaborCount,
      totalMaterialUsed,
      totalMaterialReceived,
      safetyIncidentCount: safetyIncidents.length
    };
  }, [equipmentFleet, idleEquipmentList, safetyIncidents, currentActivities, productionList, laborSummary, materialsList]);

  // Merge active day's live Daily Km Accomplishment & site context so Monthly Summary & PDF reflect unsaved edits immediately
  const liveDailySiteLogs = useMemo<Record<string, DailySiteLogEntry>>(() => {
    const base = { ...(project.dailySiteLogs || {}) };
    const existing = base[selectedDate] || ({ date: selectedDate } as DailySiteLogEntry);
    const trimmedKm = dailyKmAccomplishment.trim();
    const parsedKm = trimmedKm === '' ? undefined : Number(trimmedKm);
    const nextEntry: DailySiteLogEntry = {
      ...existing,
      date: selectedDate,
      dailyNotes,
      isNoWorkDay,
      weather,
      shift,
      equipmentFleet,
      idleEquipmentList,
      safetyIncidents,
      toolboxTalkConducted,
      toolboxTalkTopic,
      toolboxAttendees,
      safetyChecklistNote
    };
    if (parsedKm !== undefined && Number.isFinite(parsedKm) && parsedKm >= 0) {
      nextEntry.dailyKmAccomplishment = parsedKm;
    } else {
      delete nextEntry.dailyKmAccomplishment;
    }
    base[selectedDate] = nextEntry;
    return base;
  }, [
    project.dailySiteLogs,
    selectedDate,
    dailyKmAccomplishment,
    dailyNotes,
    isNoWorkDay,
    weather,
    shift,
    equipmentFleet,
    idleEquipmentList,
    safetyIncidents,
    toolboxTalkConducted,
    toolboxTalkTopic,
    toolboxAttendees,
    safetyChecklistNote
  ]);

  // Check activities exceeding BOQ quantity threshold (> 20% variance)
  const activitiesExceedingBoq = useMemo(() => {
    if (!project.quantities || project.quantities.length === 0) return [];
    return currentActivities.map(act => {
      const secTarget = sections.find(s => s.id === act.activityType);
      const secName = secTarget?.name || act.activityName || '';
      const qty = Number(act.quantityExecuted ?? act.metricKm ?? act.metricM3 ?? act.pcsThisDay ?? 0);
      const boqInfo = checkBoqQuantityVariance(act.activityType, secName, qty, project.quantities);
      return {
        act,
        secName,
        qty,
        boqInfo
      };
    }).filter(item => item.boqInfo.exceedsVariance);
  }, [currentActivities, sections, project.quantities]);

  // Available Standard 16 Activities not currently in the active sections list
  const removedStandardSections = useMemo(() => {
    const activeIds = new Set(sections.map(s => s.id));
    return WORK_SECTIONS.filter(s => !activeIds.has(s.id));
  }, [sections]);

  // Section cumulative calculations
  const getSectionCumulativeTotals = (sectionId: string) => {
    const curActs = activities.filter(a => a.date === selectedDate && a.activityType === sectionId);
    const prevActs = activities.filter(a => a.date < selectedDate && a.activityType === sectionId);

    let prevVal = 0;
    let curVal = 0;

    curActs.forEach(a => {
      if (['1','2','6','7','8','9','10','11','12','18'].includes(sectionId)) {
        curVal += Number(a.metricKm) || Number(a.metricM3) || 0;
      } else if (['3.1','3.2','4','5'].includes(sectionId)) {
        curVal += Number(a.metricM3) || Number(a.metricKm) || 0;
      } else if (sectionId === '13') {
        curVal += Number(a.pcsThisDay) || 0;
      } else if (['14', '14.1', '14.2', '15', '16', '17'].includes(sectionId)) {
        curVal += Number(a.quantityExecuted ?? a.metricKm) || 0;
      } else {
        curVal += Number(a.metricKm) || 0;
      }
    });

    prevActs.forEach(a => {
      if (['1','2','6','7','8','9','10','11','12','18'].includes(sectionId)) {
        prevVal += Number(a.metricKm) || Number(a.metricM3) || 0;
      } else if (['3.1','3.2','4','5'].includes(sectionId)) {
        prevVal += Number(a.metricM3) || Number(a.metricKm) || 0;
      } else if (sectionId === '13') {
        prevVal += Number(a.pcsThisDay) || 0;
      } else if (['14', '14.1', '14.2', '15', '16', '17'].includes(sectionId)) {
        prevVal += Number(a.quantityExecuted ?? a.metricKm) || 0;
      } else {
        prevVal += Number(a.metricKm) || 0;
      }
    });

    return {
      previous: prevVal,
      current: curVal,
      cumulative: prevVal + curVal
    };
  };

  const getStructureKeyForSection = (sectionId: string): SubTableKey | null => {
    if (sectionId === '14') return 'pipe';
    if (sectionId === '15' || sectionId === '14.1') return 'box';
    if (sectionId === '16' || sectionId === '14.2') return 'slab';
    if (sectionId === '17') return 'bridge';
    return null;
  };

  const getStructurePlaceholder = (structKey: SubTableKey | null): string => {
    if (structKey === 'pipe') return 'e.g. Stn 200+313';
    if (structKey === 'box') return 'e.g. Box Culvert @ Km 195+600';
    if (structKey === 'slab') return 'e.g. Slab Culvert @ Km 197+200';
    if (structKey === 'bridge') return 'e.g. Wabe Bridge @ Km 198+450';
    return 'From 210+000';
  };

  const ensureSectionVisible = useCallback((sectionId: string) => {
    setSections(prev => {
      if (prev.some(s => s.id === sectionId)) return prev;
      const standardMatch = WORK_SECTIONS.find(s => s.id === sectionId);
      if (!standardMatch) return prev;
      const updated = deduplicateSections([...prev, standardMatch]).sort((a, b) => {
        const idxA = WORK_SECTIONS.findIndex(s => s.id === a.id);
        const idxB = WORK_SECTIONS.findIndex(s => s.id === b.id);
        return (idxA !== -1 ? idxA : 999) - (idxB !== -1 ? idxB : 999);
      });
      try {
        localStorage.setItem(`era_active_sections_${project.id}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, [project.id]);

  // Handlers for activity rows (unified for Roadwork & Special Structures)
  const handleAddRowAt = (
    sectionId: string,
    locationPreset?: string,
    options?: {
      date?: string;
      description?: string;
      side?: string;
      stageName?: string;
      stagePct?: number;
      status?: DailyActivityRecord['status'];
      scrollIntoView?: boolean;
      skipAutoSave?: boolean;
      updateIfExistsOnDate?: boolean;
    }
  ): DailyActivityRecord | null => {
    const baseActivities = latestStateRef.current.activities;
    const targetDate = options?.date || selectedDate;
    const defaultUnit = getDefaultUnit(sectionId);
    let loc = locationPreset || '';
    let actName =
      sections.find(s => s.id === sectionId)?.name ||
      WORK_SECTIONS.find(s => s.id === sectionId)?.name ||
      '';
    let desc = options?.description?.trim() || '';
    let stage: string | undefined = options?.stageName?.trim() || undefined;

    const structKey = getStructureKeyForSection(sectionId);
    const isPipe = structKey === 'pipe';
    const isBox = structKey === 'box';
    const isSlab = structKey === 'slab';
    const isBridge = structKey === 'bridge';

    if (structKey) {
      const cleanedPreset = cleanLocationLabel(locationPreset);
      const existingOnDate = cleanedPreset
        ? findDuplicateStructureLocation(baseActivities, structKey, cleanedPreset, targetDate)
        : undefined;
      if (existingOnDate) {
        if (options?.updateIfExistsOnDate) {
          const validStages = STRUCTURE_STAGE_LABELS[structKey];
          const chosenStage = stage && validStages.includes(stage) ? stage : validStages[0];
          const priorRec = getPreviousRecordForLocation(baseActivities, structKey, cleanedPreset, targetDate);
          const weights = resolveStructureWeightsPct(
            structKey,
            existingOnDate.stageWeights ?? priorRec?.stageWeights,
            project.structureStageWeights?.[structKey]
          );
          const stageVals = [...getStructureStageValues(structKey, existingOnDate, 0)];
          const stageIdx = validStages.indexOf(chosenStage);
          if (stageIdx >= 0 && options?.stagePct !== undefined && Number.isFinite(options.stagePct)) {
            stageVals[stageIdx] = Math.min(100, Math.max(0, Number(options.stagePct)));
          }
          const prevFallback = isBridge ? (existingOnDate.bridgePrevious ?? 0) : (existingOnDate.pipePreviousPct ?? 0);
          const metrics = computeStructureStageMetrics(structKey, stageVals, prevFallback, priorRec, weights);
          const nextStatus: DailyActivityRecord['status'] =
            metrics.isComplete ? 'Completed' : (options?.status || 'In Progress');

          const updatedRow: DailyActivityRecord = {
            ...existingOnDate,
            description: desc || `${cleanedPreset} - ${chosenStage}`,
            stageWeights: weights,
            structureToDateNo: metrics.toDateNo,
            quantityExecuted: metrics.dailyExecutedNo,
            metricKm: metrics.dailyExecutedNo,
            unit: 'No.',
            status: nextStatus,
            isComplete: metrics.isComplete || nextStatus === 'Completed',
            updatedAt: new Date().toISOString(),
            ...(isPipe ? {
              pipeSelectedStage: chosenStage,
              pipeExcavationPct: stageVals[0] ?? 0,
              pipeMasonryPct: stageVals[1] ?? 0,
              pipePavedWaterwayPct: stageVals[2] ?? 0,
              pipeInstallationPct: stageVals[3] ?? 0,
              pipeBackfillPct: stageVals[4] ?? 0,
              pipePreviousPct: metrics.previousPct,
              pipeDailyProgressPct: metrics.dailyProgressPct,
              pipeToDatePct: metrics.toDatePct
            } : {}),
            ...(isBox ? {
              boxCulvertSelectedStage: chosenStage,
              boxExcavationPct: stageVals[0] ?? 0,
              boxBottomSlabPct: stageVals[1] ?? 0,
              boxWallsPct: stageVals[2] ?? 0,
              boxTopSlabPct: stageVals[3] ?? 0,
              boxWingwallsPct: stageVals[4] ?? 0,
              boxBackfillPct: stageVals[5] ?? 0,
              pipePreviousPct: metrics.previousPct,
              pipeDailyProgressPct: metrics.dailyProgressPct,
              pipeToDatePct: metrics.toDatePct
            } : {}),
            ...(isSlab ? {
              slabCulvertSelectedStage: chosenStage,
              slabExcavationPct: stageVals[0] ?? 0,
              slabAbutmentPct: stageVals[1] ?? 0,
              slabDeckPct: stageVals[2] ?? 0,
              slabWingwallsPct: stageVals[3] ?? 0,
              slabPitchingPct: stageVals[4] ?? 0,
              slabBackfillPct: stageVals[5] ?? 0,
              pipePreviousPct: metrics.previousPct,
              pipeDailyProgressPct: metrics.dailyProgressPct,
              pipeToDatePct: metrics.toDatePct
            } : {}),
            ...(isBridge ? {
              bridgeSelectedStage: chosenStage,
              bridgeFoundationPct: stageVals[0] ?? 0,
              bridgeAbutmentPct: stageVals[1] ?? 0,
              bridgePierPct: stageVals[2] ?? 0,
              bridgeGirderPct: stageVals[3] ?? 0,
              bridgeSlabPct: stageVals[4] ?? 0,
              bridgeApproachPct: stageVals[5] ?? 0,
              bridgePrevious: metrics.previousPct,
              bridgeDailyProgress: metrics.dailyProgressPct,
              bridgeToDate: metrics.toDatePct
            } : {})
          };

          const updatedList = baseActivities.map(a => (a.id === existingOnDate.id ? updatedRow : a));
          syncFutureDates(structKey, cleanedPreset, targetDate, updatedList, project.structureStageWeights?.[structKey]);
          ensureSectionVisible(sectionId);
          if (workRegisterActivityFilter !== 'ALL' && workRegisterActivityFilter !== sectionId) {
            setWorkRegisterActivityFilter('ALL');
          }
          if (workRegisterStatusFilter !== 'ALL') {
            setWorkRegisterStatusFilter('ALL');
          }
          if (searchQuery.trim()) {
            setSearchQuery('');
          }
          expandStructureView(structKey);
          if (targetDate === selectedDate && isNoWorkDay) {
            setIsNoWorkDay(false);
          }
          if (!options?.skipAutoSave) {
            triggerDebouncedSave(updatedList, `Updated ${chosenStage} for ${cleanedPreset}`);
          }
          if (options?.scrollIntoView) {
            setTimeout(() => {
              document.getElementById(`special-structure-${structKey}`)?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest'
              });
            }, 100);
          }
          return updatedRow;
        }
        showNotice(
          'warning',
          `Duplicate location blocked: "${cleanedPreset}" already exists on ${targetDate}. Every location must be unique.`,
          4000
        );
        return null;
      }
      const validStages = STRUCTURE_STAGE_LABELS[structKey];
      const chosenStage = stage && validStages.includes(stage) ? stage : validStages[0];
      stage = chosenStage;

      if (isPipe) {
        loc = generateUniqueStructureLocation(baseActivities, 'pipe', targetDate, cleanedPreset || '200+313');
        actName = 'RCP Pipe Construction';
        desc = desc || `RCP Culvert at Stn ${loc} - ${chosenStage}`;
      } else if (isBox) {
        loc = generateUniqueStructureLocation(baseActivities, 'box', targetDate, cleanedPreset || 'Box Culvert @ Km 195+600 (2x2m)');
        actName = 'Box Culvert Construction';
        desc = desc || `Box Culvert at ${loc} - ${chosenStage}`;
      } else if (isSlab) {
        loc = generateUniqueStructureLocation(baseActivities, 'slab', targetDate, cleanedPreset || 'Slab Culvert @ Km 197+200 (Span 4m)');
        actName = 'Slab Culvert Construction';
        desc = desc || `Slab Culvert at ${loc} - ${chosenStage}`;
      } else if (isBridge) {
        loc = generateUniqueStructureLocation(baseActivities, 'bridge', targetDate, cleanedPreset || 'Bridge @ Km 198+450');
        actName = 'Bridge Construction';
        desc = desc || `${loc} - ${chosenStage}`;
      }
    }

    const isExplicitPreset = Boolean(cleanLocationLabel(locationPreset));
    const priorRecord = structKey && isExplicitPreset
      ? getPreviousRecordForLocation(baseActivities, structKey, loc, targetDate)
      : undefined;
    const initialWeights = structKey
      ? resolveStructureWeightsPct(structKey, priorRecord?.stageWeights, project.structureStageWeights?.[structKey])
      : undefined;
    const inheritedStages = structKey
      ? [...getStructureStageValues(structKey, priorRecord, 0)]
      : [];

    if (structKey && stage && options?.stagePct !== undefined && Number.isFinite(options.stagePct)) {
      const stageIdx = STRUCTURE_STAGE_LABELS[structKey].indexOf(stage);
      if (stageIdx >= 0) {
        const clampedPct = Math.min(100, Math.max(0, Number(options.stagePct)));
        inheritedStages[stageIdx] = Math.max(inheritedStages[stageIdx] ?? 0, clampedPct);
      }
    }

    const initialMetrics = structKey
      ? computeStructureStageMetrics(structKey, inheritedStages, 0, priorRecord, initialWeights)
      : undefined;

    const resolvedStatus: DailyActivityRecord['status'] =
      options?.status || (initialMetrics?.isComplete ? 'Completed' : 'In Progress');

    const newAct: DailyActivityRecord = {
      id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      date: targetDate,
      activityType: sectionId,
      activityName: actName,
      description: desc,
      startStationKm: loc,
      endStationKm: '',
      // Pipe fields
      pipeLocation: isPipe ? loc : undefined,
      pipeSelectedStage: isPipe ? stage : undefined,
      pipeExcavationPct: isPipe ? (inheritedStages[0] ?? 0) : undefined,
      pipeMasonryPct: isPipe ? (inheritedStages[1] ?? 0) : undefined,
      pipePavedWaterwayPct: isPipe ? (inheritedStages[2] ?? 0) : undefined,
      pipeInstallationPct: isPipe ? (inheritedStages[3] ?? 0) : undefined,
      pipeBackfillPct: isPipe ? (inheritedStages[4] ?? 0) : undefined,
      pipePreviousPct: (isPipe || isBox || isSlab) ? (initialMetrics?.previousPct ?? 0) : undefined,
      pipeDailyProgressPct: (isPipe || isBox || isSlab) ? (initialMetrics?.dailyProgressPct ?? 0) : undefined,
      pipeToDatePct: (isPipe || isBox || isSlab) ? (initialMetrics?.toDatePct ?? 0) : undefined,
      // Box Culvert fields
      boxCulvertLocation: isBox ? loc : undefined,
      boxCulvertSelectedStage: isBox ? stage : undefined,
      boxExcavationPct: isBox ? (inheritedStages[0] ?? 0) : undefined,
      boxBottomSlabPct: isBox ? (inheritedStages[1] ?? 0) : undefined,
      boxWallsPct: isBox ? (inheritedStages[2] ?? 0) : undefined,
      boxTopSlabPct: isBox ? (inheritedStages[3] ?? 0) : undefined,
      boxWingwallsPct: isBox ? (inheritedStages[4] ?? 0) : undefined,
      boxBackfillPct: isBox ? (inheritedStages[5] ?? 0) : undefined,
      // Slab Culvert fields
      slabCulvertLocation: isSlab ? loc : undefined,
      slabCulvertSelectedStage: isSlab ? stage : undefined,
      slabExcavationPct: isSlab ? (inheritedStages[0] ?? 0) : undefined,
      slabAbutmentPct: isSlab ? (inheritedStages[1] ?? 0) : undefined,
      slabDeckPct: isSlab ? (inheritedStages[2] ?? 0) : undefined,
      slabWingwallsPct: isSlab ? (inheritedStages[3] ?? 0) : undefined,
      slabPitchingPct: isSlab ? (inheritedStages[4] ?? 0) : undefined,
      slabBackfillPct: isSlab ? (inheritedStages[5] ?? 0) : undefined,
      // Bridge fields
      bridgeLocation: isBridge ? loc : undefined,
      bridgeSelectedStage: isBridge ? stage : undefined,
      bridgeFoundationPct: isBridge ? (inheritedStages[0] ?? 0) : undefined,
      bridgeAbutmentPct: isBridge ? (inheritedStages[1] ?? 0) : undefined,
      bridgePierPct: isBridge ? (inheritedStages[2] ?? 0) : undefined,
      bridgeGirderPct: isBridge ? (inheritedStages[3] ?? 0) : undefined,
      bridgeSlabPct: isBridge ? (inheritedStages[4] ?? 0) : undefined,
      bridgeApproachPct: isBridge ? (inheritedStages[5] ?? 0) : undefined,
      bridgePrevious: isBridge ? (initialMetrics?.previousPct ?? 0) : undefined,
      bridgeDailyProgress: isBridge ? (initialMetrics?.dailyProgressPct ?? 0) : undefined,
      bridgeToDate: isBridge ? (initialMetrics?.toDatePct ?? 0) : undefined,
      stageWeights: initialWeights,
      structureToDateNo: initialMetrics?.toDateNo,
      quantityExecuted: structKey ? (initialMetrics?.dailyExecutedNo ?? 0) : undefined,
      metricKm: structKey ? (initialMetrics?.dailyExecutedNo ?? 0) : undefined,
      side: options?.side || 'Full Width',
      unit: structKey ? 'No.' : defaultUnit,
      qcStatus: 'Approved',
      status: resolvedStatus,
      isComplete: resolvedStatus === 'Completed' || Boolean(initialMetrics?.isComplete),
      weatherCondition: weather,
      workingHours: 8.0,
      createdAt: new Date().toISOString(),
      equipmentList: []
    };

    ensureSectionVisible(sectionId);
    if (workRegisterActivityFilter !== 'ALL' && workRegisterActivityFilter !== sectionId) {
      setWorkRegisterActivityFilter('ALL');
    }
    if (workRegisterStatusFilter !== 'ALL') {
      setWorkRegisterStatusFilter('ALL');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
    if (structKey) {
      expandStructureView(structKey);
    }

    const updatedList = [...baseActivities, newAct];
    if (targetDate === selectedDate && isNoWorkDay) {
      setIsNoWorkDay(false);
    }
    if (!options?.skipAutoSave) {
      triggerDebouncedSave(updatedList, `Added row to section ${sectionId}`);
    }
    if (structKey && options?.scrollIntoView) {
      setTimeout(() => {
        document.getElementById(`special-structure-${structKey}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest'
        });
      }, 100);
    }
    return newAct;
  };

  const handleDeleteRow = (id: string) => {
    const updated = latestStateRef.current.activities.filter(a => a.id !== id);
    setSelectedRowIds(prev => prev.filter(rId => rId !== id));
    setConfirmActionKey(null);
    triggerDebouncedSave(updated, 'Deleted activity record');
  };

  // DELETE ANY ACTIVITY SECTION (FROM STANDARD OR CUSTOM)
  const handleDeleteSection = (sectionId: string) => {
    const target = sections.find(s => s.id === sectionId);
    const title = target?.name || sectionId;
    const updatedActivities = latestStateRef.current.activities.filter(a => a.activityType !== sectionId);
    const updatedSections = sections.filter(s => s.id !== sectionId);
    setSections(updatedSections);
    setConfirmActionKey(null);
    triggerDebouncedSave(updatedActivities, `Deleted section ${sectionId} (${title})`);
  };

  // ADD BACK AN ACTIVITY FROM THE EXISTING STANDARD ACTIVITIES
  const handleAddBackStandardSection = (sec: WorkRegisterSectionDef) => {
    const updated = deduplicateSections([...sections, sec]).sort((a, b) => {
      const idxA = WORK_SECTIONS.findIndex(s => s.id === a.id);
      const idxB = WORK_SECTIONS.findIndex(s => s.id === b.id);
      return (idxA !== -1 ? idxA : 999) - (idxB !== -1 ? idxB : 999);
    });
    setSections(updated);
    handleAddRowAt(sec.id);
  };

  // RESTORE ALL STANDARD ACTIVITIES
  const handleRestoreAllStandardSections = () => {
    setSections(WORK_SECTIONS);
    try {
      localStorage.setItem(`era_active_sections_${project.id}`, JSON.stringify(WORK_SECTIONS));
    } catch {}
    setConfirmActionKey(null);
    setIsAddSectionOpen(false);
    showNotice('success', `Restored all ${WORK_SECTIONS.length} standard ERA activity sections.`, 3500);
  };

  const handleMoveSectionUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...sections];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    setSections(updated);
    try {
      localStorage.setItem(`era_active_sections_${project.id}`, JSON.stringify(updated));
    } catch {}
  };

  const handleMoveSectionDown = (index: number) => {
    if (index >= sections.length - 1) return;
    const updated = [...sections];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    setSections(updated);
    try {
      localStorage.setItem(`era_active_sections_${project.id}`, JSON.stringify(updated));
    } catch {}
  };

  const handleClearSectionEntries = (sectionId: string) => {
    const updated = latestStateRef.current.activities.filter(
      a => !(a.date === selectedDate && a.activityType === sectionId)
    );
    setConfirmActionKey(null);
    triggerDebouncedSave(updated, `Cleared entries for section ${sectionId}`);
  };

  // Cell Update with Debounced Auto-Save
  const handleCellUpdate = (id: string, field: keyof DailyActivityRecord, value: any) => {
    const currentList = latestStateRef.current.activities;
    const isStructLocField =
      field === 'pipeLocation' ||
      field === 'boxCulvertLocation' ||
      field === 'slabCulvertLocation' ||
      field === 'bridgeLocation';

    if (isStructLocField) {
      const cleaned = cleanLocationLabel(String(value ?? ''));
      const target = currentList.find(a => a.id === id);
      if (target) {
        const sType: SubTableKey =
          field === 'pipeLocation' ? 'pipe' :
          field === 'boxCulvertLocation' ? 'box' :
          field === 'slabCulvertLocation' ? 'slab' : 'bridge';
        if (cleaned && findDuplicateStructureLocation(currentList, sType, cleaned, target.date, id)) {
          showNotice(
            'warning',
            `Duplicate location blocked: "${cleaned}" already exists on ${target.date}. Every location must be unique.`,
            4000
          );
          return;
        }
        const updated = currentList.map(a =>
          a.id === id
            ? { ...a, [field]: cleaned, startStationKm: cleaned, updatedAt: new Date().toISOString() }
            : a
        );
        triggerDebouncedSave(updated, `Updated ${field}`);
        return;
      }
    }

    const updated = currentList.map(a => {
      if (a.id === id) {
        const newAct = { ...a, [field]: value, updatedAt: new Date().toISOString() };
        if (field === 'status') {
          newAct.isComplete = value === 'Completed' || value === 'Complete';
        }
        if (field === 'isComplete') {
          newAct.status = value ? 'Completed' : 'Pending';
        }
        if (field === 'metricM') {
          const numM = parseFloat(value) || 0;
          if (['1', '2', '6', '7', '8', '9', '10', '11', '12', '18'].includes(a.activityType)) {
            newAct.metricKm = numM / 1000;
            newAct.quantityExecuted = numM / 1000;
          } else if (a.activityType === '13') {
            newAct.pcsThisDay = numM;
            newAct.quantityExecuted = numM;
          }
        }
        if (field === 'metricKm') {
          const numKm = parseFloat(value) || 0;
          newAct.quantityExecuted = numKm;
          if (['1', '2', '10', '11', '12'].includes(a.activityType)) {
            newAct.metricM = numKm * 1000;
          } else if (['3.1', '3.2', '4', '5'].includes(a.activityType)) {
            newAct.metricM3 = numKm;
          } else if (a.activityType === '13') {
            newAct.pcsThisDay = numKm;
          }
        }
        return newAct;
      }
      return a;
    });
    triggerDebouncedSave(updated, `Updated ${field}`);
  };

  const roadworkSections = useMemo(
    () => sections.filter(s => !s.isSpecial && !['14', '15', '16', '17', '14.1', '14.2'].includes(s.id)),
    [sections]
  );

  const structureSections = useMemo(() => {
    const activeSpecials = sections.filter(s => s.isSpecial || ['14', '15', '16', '17', '14.1', '14.2'].includes(s.id));
    const standardSpecials = WORK_SECTIONS.filter(s => s.isSpecial || ['14', '15', '16', '17'].includes(s.id));
    const byId = new Map<string, WorkRegisterSectionDef>();
    activeSpecials.forEach(s => byId.set(s.id, s));
    standardSpecials.forEach(s => {
      if (!byId.has(s.id)) byId.set(s.id, s);
    });
    return Array.from(byId.values());
  }, [sections]);

  const allQuickSections = useMemo(
    () => [...roadworkSections, ...structureSections],
    [roadworkSections, structureSections]
  );

  useEffect(() => {
    if (allQuickSections.length > 0 && !allQuickSections.some(s => s.id === inlineQuickSectionId)) {
      setInlineQuickSectionId(allQuickSections[0].id);
    }
  }, [allQuickSections, inlineQuickSectionId]);

  const inlineStructKey = getStructureKeyForSection(inlineQuickSectionId);
  const inlineIncompleteStations = useMemo(
    () =>
      inlineStructKey
        ? getIncompleteStructureStations(
            activities,
            inlineStructKey,
            selectedDate,
            project.structureStageWeights?.[inlineStructKey]
          )
        : [],
    [activities, inlineStructKey, selectedDate, project.structureStageWeights]
  );

  const quickLogStructKeyMemo = getStructureKeyForSection(quickLogSectionId);
  const quickLogIncompleteStations = useMemo(
    () =>
      quickLogStructKeyMemo
        ? getIncompleteStructureStations(
            activities,
            quickLogStructKeyMemo,
            quickLogDate || selectedDate,
            project.structureStageWeights?.[quickLogStructKeyMemo]
          )
        : [],
    [activities, quickLogStructKeyMemo, quickLogDate, selectedDate, project.structureStageWeights]
  );

  useEffect(() => {
    if (!inlineStructKey) {
      setInlineQuickStage('');
      return;
    }
    if (inlineIncompleteStations.length === 0) {
      if (inlineQuickStationMode !== 'new') {
        setInlineQuickStationMode('new');
      }
      const stages = STRUCTURE_STAGE_LABELS[inlineStructKey];
      setInlineQuickStage(prev => (prev && stages.includes(prev) ? prev : stages[0]));
      return;
    }
    if (inlineQuickStationMode === 'existing') {
      const matched = inlineIncompleteStations.find(
        s => normalizeLocationKey(s.location) === normalizeLocationKey(inlineQuickFrom)
      );
      const active = matched || inlineIncompleteStations[0];
      if (!matched) {
        setInlineQuickFrom(active.location);
      }
      const incompleteLabels = active.incompleteStages.map(st => st.label);
      setInlineQuickStage(prev =>
        prev && incompleteLabels.includes(prev) ? prev : (incompleteLabels[0] || STRUCTURE_STAGE_LABELS[inlineStructKey][0])
      );
    } else {
      const stages = STRUCTURE_STAGE_LABELS[inlineStructKey];
      setInlineQuickStage(prev => (prev && stages.includes(prev) ? prev : stages[0]));
    }
  }, [inlineStructKey, inlineIncompleteStations, inlineQuickStationMode, inlineQuickFrom]);

  useEffect(() => {
    if (!isQuickLogModalOpen || !quickLogStructKeyMemo) return;
    if (quickLogIncompleteStations.length === 0) {
      if (quickLogStationMode !== 'new') {
        setQuickLogStationMode('new');
      }
      const stages = STRUCTURE_STAGE_LABELS[quickLogStructKeyMemo];
      setQuickLogStage(prev => (prev && stages.includes(prev) ? prev : stages[0]));
      return;
    }
    if (quickLogStationMode === 'existing') {
      const matched = quickLogIncompleteStations.find(
        s => normalizeLocationKey(s.location) === normalizeLocationKey(quickLogStationFrom)
      );
      const active = matched || quickLogIncompleteStations[0];
      if (!matched) {
        setQuickLogStationFrom(active.location);
      }
      const incompleteLabels = active.incompleteStages.map(st => st.label);
      setQuickLogStage(prev =>
        prev && incompleteLabels.includes(prev)
          ? prev
          : (incompleteLabels[0] || STRUCTURE_STAGE_LABELS[quickLogStructKeyMemo][0])
      );
    } else {
      const stages = STRUCTURE_STAGE_LABELS[quickLogStructKeyMemo];
      setQuickLogStage(prev => (prev && stages.includes(prev) ? prev : stages[0]));
    }
  }, [isQuickLogModalOpen, quickLogStructKeyMemo, quickLogIncompleteStations, quickLogStationMode, quickLogStationFrom]);

  const handleOpenQuickLogModal = (presetSectionId?: string) => {
    const preferredSection =
      (presetSectionId
        ? allQuickSections.find(s => s.id === presetSectionId)
        : undefined) ||
      (workRegisterActivityFilter !== 'ALL'
        ? allQuickSections.find(s => s.id === workRegisterActivityFilter)
        : undefined) ||
      roadworkSections[0] ||
      allQuickSections[0] ||
      WORK_SECTIONS[0];

    const sKey = getStructureKeyForSection(preferredSection.id);
    const initialIncomplete = sKey
      ? getIncompleteStructureStations(
          latestStateRef.current.activities,
          sKey,
          selectedDate,
          project.structureStageWeights?.[sKey]
        )
      : [];
    setQuickLogDate(selectedDate);
    setQuickLogSectionId(preferredSection.id);
    setQuickLogUnit(getDefaultUnit(preferredSection.id));
    setQuickLogDesc('');
    if (sKey && initialIncomplete.length > 0) {
      setQuickLogStationMode('existing');
      setQuickLogStationFrom(initialIncomplete[0].location);
      setQuickLogStage(initialIncomplete[0].incompleteStages[0]?.label || STRUCTURE_STAGE_LABELS[sKey][0]);
    } else {
      setQuickLogStationMode('new');
      setQuickLogStationFrom('');
      setQuickLogStage(sKey ? STRUCTURE_STAGE_LABELS[sKey][0] : '');
    }
    setQuickLogStationTo('');
    setQuickLogSide('Full Width');
    setQuickLogQty('');
    setQuickLogStagePct('');
    setQuickLogStatus('In Progress');
    setQuickLogError(null);
    setIsQuickLogModalOpen(true);
  };

  const handleQuickAddAction = (sectionId: string) => {
    if (isReadonly) return;
    const sKey = getStructureKeyForSection(sectionId);
    const created = handleAddRowAt(sectionId, undefined, {
      status: 'In Progress',
      scrollIntoView: Boolean(sKey)
    });
    if (!created) return;
    const secDef = allQuickSections.find(s => s.id === sectionId) || WORK_SECTIONS.find(s => s.id === sectionId);
    const secTitle = secDef ? `${secDef.customLabel || secDef.id}. ${secDef.name}` : `Sec ${sectionId}`;
    const locNote =
      created.bridgeLocation ||
      created.pipeLocation ||
      created.boxCulvertLocation ||
      created.slabCulvertLocation;
    showNotice(
      'success',
      locNote
        ? `Added ${secTitle} (${locNote}) — edit station or stage below.`
        : `Added new row under ${secTitle}.`,
      3500
    );
  };

  const buildActivityForSection = (params: {
    date: string;
    sectionId: string;
    description: string;
    startStationKm?: string;
    endStationKm?: string;
    side?: string;
    qtyValue?: number;
    unit?: string;
    status?: 'Pending' | 'In Progress' | 'Completed' | 'Delayed';
  }): DailyActivityRecord => {
    const targetSec = sections.find(s => s.id === params.sectionId) || WORK_SECTIONS.find(s => s.id === params.sectionId) || WORK_SECTIONS[0];
    const qty = Number.isFinite(params.qtyValue) ? Number(params.qtyValue) : 0;
    const isLinearLength = ['1', '2', '10', '11', '12'].includes(targetSec.id);
    const isVolume = ['3.1', '3.2', '4', '5'].includes(targetSec.id);
    const isPiece = targetSec.id === '13';
    const nextStatus = params.status || 'In Progress';

    return {
      id: 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      date: params.date,
      activityType: targetSec.id,
      activityName: targetSec.name,
      description: params.description,
      startStationKm: (params.startStationKm || '').trim(),
      endStationKm: (params.endStationKm || '').trim(),
      side: params.side || 'Full Width',
      unit: params.unit || getDefaultUnit(targetSec.id),
      metricKm: isVolume ? qty : qty,
      metricM: isLinearLength ? qty * 1000 : qty,
      metricM3: isVolume ? qty : undefined,
      pcsThisDay: isPiece ? qty : undefined,
      quantityExecuted: qty,
      qcStatus: 'Approved',
      status: nextStatus,
      isComplete: nextStatus === 'Completed',
      weatherCondition: weather,
      workingHours: 8.0,
      createdAt: new Date().toISOString(),
      equipmentList: []
    };
  };

  const handleInlineQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadonly) return;
    const secId = inlineQuickSectionId || roadworkSections[0]?.id || '1';
    const targetSec = allQuickSections.find(s => s.id === secId) || WORK_SECTIONS[0];
    const sKey = getStructureKeyForSection(targetSec.id);

    if (sKey) {
      const stagePctNum = inlineQuickStagePct.trim() !== ''
        ? Math.min(100, Math.max(0, parseFloat(inlineQuickStagePct) || 0))
        : undefined;
      const isSelectingExisting = inlineQuickStationMode === 'existing' && Boolean(inlineQuickFrom.trim());
      const created = handleAddRowAt(targetSec.id, inlineQuickFrom.trim() || undefined, {
        description: inlineQuickDesc.trim() || undefined,
        stageName: inlineQuickStage || undefined,
        stagePct: stagePctNum,
        status: stagePctNum === 100 && inlineQuickStage === STRUCTURE_STAGE_LABELS[sKey][STRUCTURE_STAGE_LABELS[sKey].length - 1]
          ? 'Completed'
          : 'In Progress',
        scrollIntoView: true,
        updateIfExistsOnDate: isSelectingExisting
      });
      if (!created) return;
      setInlineQuickDesc('');
      if (!isSelectingExisting) {
        setInlineQuickFrom('');
        setInlineQuickStationMode('existing');
      }
      setInlineQuickTo('');
      setInlineQuickQty('');
      setInlineQuickStagePct('');
      const locLabel =
        created.bridgeLocation ||
        created.pipeLocation ||
        created.boxCulvertLocation ||
        created.slabCulvertLocation ||
        created.startStationKm;
      showNotice(
        'success',
        `${isSelectingExisting ? 'Logged progress for' : 'Added'} ${targetSec.customLabel || targetSec.id}. ${targetSec.name} (${locLabel}).`,
        3200
      );
      return;
    }

    const qtyVal = parseFloat(inlineQuickQty) || 0;
    const newAct = buildActivityForSection({
      date: selectedDate,
      sectionId: targetSec.id,
      description: inlineQuickDesc.trim() || targetSec.name,
      startStationKm: inlineQuickFrom,
      endStationKm: inlineQuickTo,
      qtyValue: qtyVal,
      unit: getDefaultUnit(targetSec.id),
      status: 'In Progress'
    });
    ensureSectionVisible(targetSec.id);
    if (workRegisterActivityFilter !== 'ALL' && workRegisterActivityFilter !== targetSec.id) {
      setWorkRegisterActivityFilter('ALL');
    }
    if (workRegisterStatusFilter !== 'ALL' && workRegisterStatusFilter !== 'In Progress') {
      setWorkRegisterStatusFilter('ALL');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
    const updatedList = [...latestStateRef.current.activities, newAct];
    if (isNoWorkDay) setIsNoWorkDay(false);
    triggerDebouncedSave(updatedList, `Added activity row to Sec ${targetSec.id}`);
    setInlineQuickDesc('');
    setInlineQuickFrom('');
    setInlineQuickTo('');
    setInlineQuickQty('');
    showNotice('success', `Added entry to ${targetSec.customLabel || targetSec.id}. ${targetSec.name}.`, 3000);
  };

  const handleSubmitQuickLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickLogDate) {
      setQuickLogError('Please select a date.');
      return;
    }

    const targetSection =
      allQuickSections.find(s => s.id === quickLogSectionId) ||
      roadworkSections[0] ||
      WORK_SECTIONS[0];

    const sKey = getStructureKeyForSection(targetSection.id);

    if (sKey) {
      const stagePctNum = quickLogStagePct.trim() !== ''
        ? Math.min(100, Math.max(0, parseFloat(quickLogStagePct) || 0))
        : undefined;
      const isSelectingExisting = quickLogStationMode === 'existing' && Boolean(quickLogStationFrom.trim());
      const created = handleAddRowAt(targetSection.id, quickLogStationFrom.trim() || undefined, {
        date: quickLogDate,
        description: quickLogDesc.trim() || undefined,
        side: quickLogSide,
        stageName: quickLogStage || undefined,
        stagePct: stagePctNum,
        status: quickLogStatus,
        scrollIntoView: true,
        skipAutoSave: quickLogDate !== selectedDate,
        updateIfExistsOnDate: isSelectingExisting
      });
      if (!created) return;

      if (quickLogDate !== selectedDate) {
        const base = latestStateRef.current.activities;
        const updatedList = base.some(a => a.id === created.id)
          ? base.map(a => (a.id === created.id ? created : a))
          : [...base, created];
        setActivities(updatedList);
        latestStateRef.current.activities = updatedList;
        commitDailySync(undefined, updatedList, `Logged ${targetSection.name} for ${quickLogDate}`);
        setSelectedDate(quickLogDate);
      }

      const locLabel =
        created.bridgeLocation ||
        created.pipeLocation ||
        created.boxCulvertLocation ||
        created.slabCulvertLocation ||
        created.startStationKm;

      setIsQuickLogModalOpen(false);
      setQuickLogDesc('');
      setQuickLogStationFrom('');
      setQuickLogStationTo('');
      setQuickLogQty('');
      setQuickLogStagePct('');
      setQuickLogError(null);
      showNotice(
        'success',
        `Logged ${targetSection.customLabel || targetSection.id}. ${targetSection.name} (${locLabel}) for ${quickLogDate}.`,
        3500
      );
      return;
    }

    const trimmedDesc = quickLogDesc.trim() || targetSection.name;
    const qtyVal = parseFloat(quickLogQty) || 0;
    const newAct = buildActivityForSection({
      date: quickLogDate,
      sectionId: targetSection.id,
      description: trimmedDesc,
      startStationKm: quickLogStationFrom,
      endStationKm: quickLogStationTo,
      side: quickLogSide,
      qtyValue: qtyVal,
      unit: quickLogUnit || getDefaultUnit(targetSection.id),
      status: quickLogStatus
    });

    ensureSectionVisible(targetSection.id);
    if (workRegisterActivityFilter !== 'ALL' && workRegisterActivityFilter !== targetSection.id) {
      setWorkRegisterActivityFilter('ALL');
    }
    if (workRegisterStatusFilter !== 'ALL' && workRegisterStatusFilter !== quickLogStatus) {
      setWorkRegisterStatusFilter('ALL');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }

    const updatedList = [...latestStateRef.current.activities, newAct];
    setActivities(updatedList);
    latestStateRef.current.activities = updatedList;
    if (quickLogDate === selectedDate && isNoWorkDay) {
      setIsNoWorkDay(false);
    }
    if (quickLogDate !== selectedDate) {
      commitDailySync(undefined, updatedList, `Logged activity for ${quickLogDate}`);
      setSelectedDate(quickLogDate);
    } else {
      triggerDebouncedSave(updatedList, `Logged activity for ${quickLogDate}`);
    }

    setIsQuickLogModalOpen(false);
    setQuickLogDesc('');
    setQuickLogStationFrom('');
    setQuickLogStationTo('');
    setQuickLogQty('');
    setQuickLogError(null);
    showNotice(
      'success',
      `Logged "${trimmedDesc}" under ${targetSection.customLabel || targetSection.id}. ${targetSection.name} for ${quickLogDate}.`,
      3500
    );
  };

  const handleAddCustomSection = () => {
    if (!newSectionName.trim()) return;
    let code = newSectionCode.trim();
    if (!code) {
      let nextNum = sections.length + 1;
      while (sections.some(s => s.id === String(nextNum))) {
        nextNum += 1;
      }
      code = String(nextNum);
    } else if (sections.some(s => s.id === code)) {
      let suffix = 2;
      while (sections.some(s => s.id === `${code}.${suffix}`)) {
        suffix += 1;
      }
      code = `${code}.${suffix}`;
    }
    const newSec: WorkRegisterSectionDef = {
      id: code,
      name: newSectionName.trim(),
      metrics: ['Description of Work', 'Station of Work', 'Side', 'Daily Progress', 'Daily Executed (m)', 'Net Daily Executed (km)'],
      isCustom: true
    };
    setSections(deduplicateSections([...sections, newSec]));
    setNewSectionName('');
    setNewSectionCode('');
    setIsAddSectionOpen(false);
    handleAddRowAt(code);
  };

  // Bulk Edit Handlers
  const handleToggleSelectAll = () => {
    if (selectedRowIds.length === currentActivities.length) {
      setSelectedRowIds([]);
    } else {
      setSelectedRowIds(currentActivities.map(a => a.id));
    }
  };

  const handleToggleSelectRow = (id: string) => {
    setSelectedRowIds(prev => 
      prev.includes(id) ? prev.filter(rId => rId !== id) : [...prev, id]
    );
  };

  const handleApplyBulkStatus = () => {
    if (selectedRowIds.length === 0) return;
    const updated = latestStateRef.current.activities.map(a => {
      if (selectedRowIds.includes(a.id)) {
        return {
          ...a,
          status: bulkStatusValue,
          qcStatus: bulkStatusValue,
          isComplete: bulkStatusValue === 'Completed' || bulkStatusValue === 'Complete',
          updatedAt: new Date().toISOString()
        };
      }
      return a;
    });
    triggerDebouncedSave(updated, `Bulk updated status to ${bulkStatusValue}`);
  };

  const handleApplyBulkSide = () => {
    if (selectedRowIds.length === 0) return;
    const updated = latestStateRef.current.activities.map(a => {
      if (selectedRowIds.includes(a.id)) {
        return { ...a, side: bulkSideValue, updatedAt: new Date().toISOString() };
      }
      return a;
    });
    triggerDebouncedSave(updated, `Bulk updated side to ${bulkSideValue}`);
  };

  const handleApplyBulkUnit = () => {
    if (selectedRowIds.length === 0) return;
    const updated = latestStateRef.current.activities.map(a => {
      if (selectedRowIds.includes(a.id)) {
        return { ...a, unit: bulkUnitValue, updatedAt: new Date().toISOString() };
      }
      return a;
    });
    triggerDebouncedSave(updated, `Bulk updated unit to ${bulkUnitValue}`);
  };

  const handleApplyBulkQuantity = () => {
    const val = parseFloat(bulkQuantityValue);
    if (isNaN(val) || selectedRowIds.length === 0) return;
    const updated = latestStateRef.current.activities.map(a => {
      if (selectedRowIds.includes(a.id)) {
        return {
          ...a,
          metricKm: val,
          metricM: ['1', '2', '10', '11', '12'].includes(a.activityType) ? val * 1000 : val,
          metricM3: val,
          pcsThisDay: a.activityType === '13' ? val : a.pcsThisDay,
          quantityExecuted: val,
          updatedAt: new Date().toISOString()
        };
      }
      return a;
    });
    triggerDebouncedSave(updated, `Bulk updated quantity to ${val}`);
    setBulkQuantityValue('');
  };

  const handleBulkDelete = () => {
    if (selectedRowIds.length === 0) return;
    const updated = latestStateRef.current.activities.filter(a => !selectedRowIds.includes(a.id));
    setSelectedRowIds([]);
    setConfirmActionKey(null);
    triggerDebouncedSave(updated, 'Bulk deleted activity records');
  };

  // Handler to Print for Specific Day
  const handleExecutePrintForDate = (dateToPrint: string) => {
    handleSelectDate(dateToPrint);
    setIsPrintSpecificDayOpen(false);
    setTimeout(() => {
      window.print();
    }, 250);
  };

  // Handler to Download Official A4 Landscape Daily Progress Report (PDF)
  const handleDownloadDprPdf = (targetDate: string = selectedDate) => {
    const isCurrent = targetDate === selectedDate;
    const dayActs = activities.filter(a => a.date === targetDate);

    if (isCurrent) {
      downloadDailyProgressReportPdf({
        project,
        dateStr: targetDate,
        activities: dayActs,
        sections,
        weather,
        shift,
        dailyKmAccomplishment,
        dailyNotes,
        isNoWorkDay,
        noWorkReason,
        noWorkNotes,
        laborSummary,
        equipmentFleet,
        idleEquipmentList,
        materialsList,
        productionList,
        siteChallenges,
        tomorrowPlans,
        safetyIncidents,
        toolboxTalkConducted,
        toolboxTalkTopic,
        toolboxAttendees,
        safetyChecklistNote,
        currentUser: currentUserObj
      });
    } else {
      const hydrated = hydrateDayFieldsFromProject(project, targetDate);
      downloadDailyProgressReportPdf({
        project,
        dateStr: targetDate,
        activities: dayActs,
        sections,
        weather: hydrated.weather,
        shift: hydrated.shift,
        dailyKmAccomplishment: hydrated.dailyKmAccomplishment,
        dailyNotes: hydrated.dailyNotes,
        isNoWorkDay: hydrated.isNoWorkDay,
        noWorkReason: hydrated.noWorkReason,
        noWorkNotes: hydrated.noWorkNotes,
        laborSummary: hydrated.laborSummary,
        equipmentFleet: hydrated.equipmentFleet,
        idleEquipmentList: hydrated.idleEquipmentList,
        materialsList: hydrated.materialsList,
        productionList: hydrated.productionList,
        siteChallenges: hydrated.siteChallenges,
        tomorrowPlans: hydrated.tomorrowPlans,
        safetyIncidents: hydrated.safetyIncidents,
        toolboxTalkConducted: hydrated.toolboxTalkConducted,
        toolboxTalkTopic: hydrated.toolboxTalkTopic,
        toolboxAttendees: hydrated.toolboxAttendees,
        safetyChecklistNote: hydrated.safetyChecklistNote,
        currentUser: currentUserObj
      });
    }

    showNotice('success', `Downloaded Daily Progress Report (PDF) for ${targetDate}.`, 3500);
  };

  // Sync non-working equipment counts (Standby / Breakdown / Maintenance) from Fleet table into Idle Register
  const handleSyncIdleFromFleet = () => {
    if (isReadonly) return;
    const additions: DailyIdleEquipmentRecord[] = [];
    const existingKeys = new Set(
      idleEquipmentList.map(item => `${item.equipmentName.trim().toLowerCase()}::${item.idleCategory}`)
    );

    const pushIfNew = (
      eq: DailyEquipmentFleetItem,
      qty: number,
      idleCategory: DailyIdleEquipmentRecord['idleCategory'],
      causeSuffix: string
    ) => {
      if (qty <= 0) return;
      const equipmentName = eq.name.trim() || 'Equipment Unit';
      const key = `${equipmentName.toLowerCase()}::${idleCategory}`;
      if (existingKeys.has(key)) return;
      existingKeys.add(key);
      const actLoc = eq.locationStation || eq.remarks || '';
      const actTag = [
        eq.activitySectionId ? `Sec ${eq.activitySectionId}` : '',
        eq.activityName || ''
      ].filter(Boolean).join(' ');
      const contextParts = [actTag, actLoc].filter(Boolean).join(' @ ');
      additions.push({
        id: `idle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        equipmentName,
        plateOrSerialNo: eq.plateNumber || '',
        capacityOrType: eq.typeCapacity || '',
        quantity: qty,
        idleCategory,
        idleHours: Math.max(0, 8 - (Number(eq.workingHours) || 0)) || 8,
        stationLocation: actLoc,
        reasonAndAction: contextParts ? `${causeSuffix} (${contextParts})` : causeSuffix
      });
    };

    equipmentFleet.forEach(eq => {
      pushIfNew(eq, Number(eq.standbyCount) || 0, 'Standby (No Front / Waiting)', 'On standby awaiting work front');
      pushIfNew(eq, Number(eq.breakdownCount) || 0, 'Mechanical Breakdown', 'Mechanical fault / repair required');
      pushIfNew(eq, Number(eq.maintenanceCount) || 0, 'Preventive Maintenance', 'Scheduled workshop servicing');
    });

    if (additions.length === 0) {
      showNotice(
        'warning',
        'All standby, breakdown, or maintenance fleet units are already listed in the Idle Equipment Register.',
        3500
      );
      return;
    }

    const next = [...idleEquipmentList, ...additions];
    setIdleEquipmentList(next);
    scheduleResourceSync({ idleEquipmentList: next }, `Synced ${additions.length} idle equipment entries from Fleet`);
    showNotice('success', `Added ${additions.length} idle equipment record(s) from Fleet Deployment.`, 3500);
  };

  const handleExportCSV = () => {
    const headers = ['Section ID', 'Activity Name', 'Description', 'From Station', 'To Station', 'Side', 'Unit', 'Daily Qty', 'Previous Total', 'Daily Executed', 'To Date Cumulative', 'Remarks & Observations', 'Status', 'QC Status'];
    const rows = currentActivities.map(a => {
      const isStruct = ['14', '14.1', '14.2', '15', '16', '17'].includes(a.activityType);
      let prevTotal = 0;
      let dailyExec = 0;
      let toDate = 0;

      if (a.activityType === '14') {
        const exc = a.pipeExcavationPct ?? 100;
        const mas = a.pipeMasonryPct ?? 100;
        const paw = a.pipePavedWaterwayPct ?? 100;
        const ins = a.pipeInstallationPct ?? 100;
        const bck = a.pipeBackfillPct ?? 100;
        toDate = Math.round((exc + mas + paw + ins + bck) / 5);
        prevTotal = a.pipePreviousPct || 0;
        dailyExec = a.pipeDailyProgressPct || 0;
      } else if (a.activityType === '15') {
        const exc = a.boxExcavationPct ?? 100;
        const btm = a.boxBottomSlabPct ?? 100;
        const wll = a.boxWallsPct ?? 100;
        const top = a.boxTopSlabPct ?? 100;
        const wng = a.boxWingwallsPct ?? 100;
        const bck = a.boxBackfillPct ?? 100;
        toDate = Math.round((exc + btm + wll + top + wng + bck) / 6);
        prevTotal = a.pipePreviousPct || 0;
        dailyExec = a.pipeDailyProgressPct || 0;
      } else if (a.activityType === '16') {
        const exc = a.slabExcavationPct ?? 100;
        const abt = a.slabAbutmentPct ?? 100;
        const dck = a.slabDeckPct ?? 100;
        const wng = a.slabWingwallsPct ?? 100;
        const ptc = a.slabPitchingPct ?? 100;
        const bck = a.slabBackfillPct ?? 100;
        toDate = Math.round((exc + abt + dck + wng + ptc + bck) / 6);
        prevTotal = a.pipePreviousPct || 0;
        dailyExec = a.pipeDailyProgressPct || 0;
      } else if (a.activityType === '17') {
        const fnd = a.bridgeFoundationPct ?? 100;
        const abt = a.bridgeAbutmentPct ?? 100;
        const per = a.bridgePierPct ?? 100;
        const gdr = a.bridgeGirderPct ?? 100;
        const slb = a.bridgeSlabPct ?? 100;
        const app = a.bridgeApproachPct ?? 100;
        toDate = Math.round((fnd + abt + per + gdr + slb + app) / 6);
        prevTotal = a.bridgePrevious || 0;
        dailyExec = a.bridgeDailyProgress || 0;
      } else {
        const totals = getSectionCumulativeTotals(a.activityType);
        prevTotal = Number(totals.previous.toFixed(2));
        dailyExec = Number(
          (a.activityType === '13'
            ? (Number(a.pcsThisDay) || Number(a.metricKm) || 0)
            : (Number(a.metricKm) || Number(a.metricM3) || 0)
          ).toFixed(2)
        );
        toDate = Number((prevTotal + dailyExec).toFixed(2));
      }

      return [
        `"${a.activityType || ''}"`,
        `"${(a.activityName || sections.find(s => s.id === a.activityType)?.name || '').replace(/"/g, '""')}"`,
        `"${(a.description || '').replace(/"/g, '""')}"`,
        `"${a.startStationKm || a.pipeLocation || a.boxCulvertLocation || a.slabCulvertLocation || a.bridgeLocation || ''}"`,
        `"${a.endStationKm || ''}"`,
        `"${a.side || 'Full Width'}"`,
        `"${a.unit || getDefaultUnit(a.activityType)}"`,
        isStruct ? (a.quantityExecuted ?? a.metricKm ?? 0) : (a.metricM || a.layerProgress || a.pcsThisDay || 0),
        prevTotal,
        dailyExec,
        toDate,
        `"${(a.remarks || '').replace(/"/g, '""')}"`,
        `"${getEffectiveTaskStatus(a)}"`,
        `"${a.qcStatus || 'Approved'}"`
      ].join(',');
    });

    const csvLines = [headers.join(','), ...rows];

    if (idleEquipmentList.length > 0) {
      csvLines.push('');
      csvLines.push('IDLE & NON-WORKING EQUIPMENT REGISTER');
      csvLines.push(['Machine Name', 'Plate / Serial No.', 'Type / Capacity', 'Qty', 'Idle Category', 'Idle Hours', 'Location / Station', 'Reason & Recovery Action'].join(','));
      idleEquipmentList.forEach(eq => {
        csvLines.push([
          `"${(eq.equipmentName || '').replace(/"/g, '""')}"`,
          `"${(eq.plateOrSerialNo || '').replace(/"/g, '""')}"`,
          `"${(eq.capacityOrType || '').replace(/"/g, '""')}"`,
          eq.quantity || 1,
          `"${(eq.idleCategory || '').replace(/"/g, '""')}"`,
          eq.idleHours || 0,
          `"${(eq.stationLocation || '').replace(/"/g, '""')}"`,
          `"${(eq.reasonAndAction || '').replace(/"/g, '""')}"`
        ].join(','));
      });
    }

    csvLines.push('');
    csvLines.push('DAILY HSE COMPLIANCE & SAFETY INCIDENTS');
    csvLines.push(`"Toolbox Talk Conducted: ${toolboxTalkConducted ? 'Yes' : 'No'}","Topic: ${(toolboxTalkTopic || '').replace(/"/g, '""')}","Attendees: ${toolboxAttendees || 0}","PPE / Traffic Checklist: ${(safetyChecklistNote || '').replace(/"/g, '""')}"`);
    if (safetyIncidents.length > 0) {
      csvLines.push(['Time', 'Station / Location', 'Incident Type', 'Severity', 'Persons Involved', 'Description', 'Immediate Corrective Action', 'Reported To', 'Status'].join(','));
      safetyIncidents.forEach(inc => {
        csvLines.push([
          `"${(inc.time || '').replace(/"/g, '""')}"`,
          `"${(inc.locationStation || '').replace(/"/g, '""')}"`,
          `"${(inc.incidentType || '').replace(/"/g, '""')}"`,
          `"${(inc.severity || '').replace(/"/g, '""')}"`,
          `"${(inc.personsInvolved || '').replace(/"/g, '""')}"`,
          `"${(inc.description || '').replace(/"/g, '""')}"`,
          `"${(inc.immediateAction || '').replace(/"/g, '""')}"`,
          `"${(inc.reportedTo || '').replace(/"/g, '""')}"`,
          `"${(inc.status || '').replace(/"/g, '""')}"`
        ].join(','));
      });
    }

    if (dailyNotes.trim() || siteChallenges.length > 0 || tomorrowPlans.length > 0) {
      csvLines.push('');
      csvLines.push('DAILY NOTES, CHALLENGES & TOMORROW PLAN');
      if (dailyNotes.trim()) {
        csvLines.push(`"Daily Manager Notes","${dailyNotes.replace(/"/g, '""')}"`);
      }
      siteChallenges.forEach((c, i) => {
        csvLines.push(`"Challenge ${i + 1}","${(c || '').replace(/"/g, '""')}"`);
      });
      tomorrowPlans.forEach((p, i) => {
        csvLines.push(`"Tomorrow Plan ${i + 1}","${(p.area || '').replace(/"/g, '""')} — ${(p.description || '').replace(/"/g, '""')} (Target: ${p.target} ${p.unit || ''})"`);
      });
    }

    const blob = new Blob(['\ufeff' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `ERA_Daily_Progress_Report_${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleLoadTemplate = (tpl: ActivityTemplate) => {
    if (!tpl.activities || tpl.activities.length === 0) {
      setConfirmActionKey(null);
      setIsTemplateModalOpen(false);
      showNotice(
        'warning',
        `Template "${tpl.name}" has no preset items yet. Log today's activities and save them as a custom template.`,
        4000
      );
      return;
    }

    const tplActivities: DailyActivityRecord[] = tpl.activities.map((item, idx) => ({
      id: 'tpl_act_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substr(2, 4),
      date: selectedDate,
      activityType: item.activityType || '14',
      activityName: item.activityName || 'Construction Activity',
      description: item.description || tpl.name,
      startStationKm: item.startStationKm || item.pipeLocation || item.boxCulvertLocation || item.slabCulvertLocation || item.bridgeLocation || '200+000',
      pipeLocation: item.pipeLocation,
      pipeSelectedStage: item.pipeSelectedStage,
      pipeExcavationPct: item.pipeExcavationPct ?? 100,
      pipeMasonryPct: item.pipeMasonryPct ?? 100,
      pipePavedWaterwayPct: item.pipePavedWaterwayPct ?? 100,
      pipeInstallationPct: item.pipeInstallationPct ?? 100,
      pipeBackfillPct: item.pipeBackfillPct ?? 100,
      boxCulvertLocation: item.boxCulvertLocation,
      boxCulvertSelectedStage: item.boxCulvertSelectedStage,
      boxExcavationPct: item.boxExcavationPct ?? 100,
      boxBottomSlabPct: item.boxBottomSlabPct ?? 100,
      boxWallsPct: item.boxWallsPct ?? 100,
      boxTopSlabPct: item.boxTopSlabPct ?? 100,
      boxWingwallsPct: item.boxWingwallsPct ?? 100,
      boxBackfillPct: item.boxBackfillPct ?? 100,
      slabCulvertLocation: item.slabCulvertLocation,
      slabCulvertSelectedStage: item.slabCulvertSelectedStage,
      slabExcavationPct: item.slabExcavationPct ?? 100,
      slabAbutmentPct: item.slabAbutmentPct ?? 100,
      slabDeckPct: item.slabDeckPct ?? 100,
      slabWingwallsPct: item.slabWingwallsPct ?? 100,
      slabPitchingPct: item.slabPitchingPct ?? 100,
      slabBackfillPct: item.slabBackfillPct ?? 100,
      bridgeLocation: item.bridgeLocation,
      bridgeSelectedStage: item.bridgeSelectedStage,
      bridgeFoundationPct: item.bridgeFoundationPct ?? 100,
      bridgeAbutmentPct: item.bridgeAbutmentPct ?? 100,
      bridgePierPct: item.bridgePierPct ?? 100,
      bridgeGirderPct: item.bridgeGirderPct ?? 100,
      bridgeSlabPct: item.bridgeSlabPct ?? 100,
      bridgeApproachPct: item.bridgeApproachPct ?? 100,
      pipePreviousPct: item.pipePreviousPct ?? 100,
      pipeDailyProgressPct: item.pipeDailyProgressPct ?? 0,
      pipeToDatePct: item.pipeToDatePct ?? 100,
      side: item.side || 'Full Width',
      unit: item.unit || 'No.',
      metricKm: item.metricKm || 0,
      qcStatus: 'Approved',
      status: item.status || 'Pending',
      weatherCondition: weather,
      workingHours: 8.0,
      createdAt: new Date().toISOString()
    }));

    const updatedList = [...latestStateRef.current.activities, ...tplActivities];
    setIsNoWorkDay(false);
    setConfirmActionKey(null);
    triggerDebouncedSave(updatedList, `Appended template "${tpl.name}"`);
    setIsTemplateModalOpen(false);
    showNotice('success', `Added ${tplActivities.length} items from template "${tpl.name}" to ${selectedDate}.`, 3500);
  };

  const handleSaveCurrentAsTemplate = () => {
    if (!newTemplateName.trim()) return;
    if (currentActivities.length === 0) {
      showNotice('warning', 'No activities recorded on this date to save as a template.', 4000);
      return;
    }
    const newTpl: ActivityTemplate = {
      id: 'tpl_custom_' + Date.now(),
      name: newTemplateName.trim(),
      description: newTemplateDesc.trim() || `Custom template saved from ${selectedDate}`,
      activities: currentActivities.map(a => ({ ...a, id: undefined }))
    };
    const updatedTemplates = [...templates, newTpl];
    setTemplates(updatedTemplates);
    try {
      localStorage.setItem(`era_activity_templates_${project.id}`, JSON.stringify(updatedTemplates));
    } catch {}
    setNewTemplateName('');
    setNewTemplateDesc('');
    showNotice('success', `Template "${newTpl.name}" saved for reuse.`, 4000);
  };

  const handleDeleteTemplate = (tplId: string) => {
    const updated = templates.filter(t => t.id !== tplId);
    setTemplates(updated);
    setConfirmActionKey(null);
    try {
      localStorage.setItem(`era_activity_templates_${project.id}`, JSON.stringify(updated));
    } catch {}
  };

  const showEmptyGuide =
    !isNoWorkDay &&
    currentActivities.length === 0 &&
    showActiveOnly &&
    workRegisterActivityFilter === 'ALL' &&
    workRegisterStatusFilter === 'ALL' &&
    !searchQuery.trim();

  return (
    <div
      data-zoomed={isViewZoomed ? 'true' : 'false'}
      className={`${isViewZoomed ? 'daily-scroll-scope' : 'daily-fit-scope'} min-h-screen w-full max-w-full min-w-0 overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans p-4 md:p-6 print:p-0 print:bg-white print:text-slate-900 relative`}
    >

      <div className="max-w-7xl w-full min-w-0 mx-auto space-y-4">

        {/* PRINT-ONLY OFFICIAL HEADER WITH MINIMIZED LOGO (ON HEADER ONLY) */}
        <div className="hidden print:block mb-4 border-b-2 border-slate-900 pb-3 print:break-inside-avoid">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-white border border-slate-300 p-0.5 flex items-center justify-center shrink-0 print-logo-container">
                <img
                  src={eraLogo}
                  alt="Ethiopian Roads Administration Logo"
                  className="w-10 h-10 object-contain print-logo-min"
                  style={{ width: '40px', height: '40px', maxWidth: '40px', maxHeight: '40px' }}
                />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide leading-tight">
                  ETHIOPIAN ROADS ADMINISTRATION
                </h2>
                <p className="text-[10px] font-bold text-slate-700">
                  Daily Project Progress Report (DPR) • {formatDisplayDate(selectedDate)}
                </p>
                <div className="text-[8.5px] text-slate-600 flex items-center gap-2 mt-0.5 font-medium">
                  <span>Directorate: <strong>{project.programDirectorate || 'Southern'}</strong></span>
                  <span>•</span>
                  <span>PMO: <strong>{project.pmo || 'PMO 1'}</strong></span>
                  {weather && (
                    <>
                      <span>•</span>
                      <span>Weather: <strong>{weather}</strong></span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="text-right text-[8.5px] text-slate-700 space-y-0.5 font-medium">
              <div>Project: <strong className="text-slate-900 font-bold">{project.name}</strong></div>
              <div>Contractor: <strong>{project.contractor || 'N/A'}</strong></div>
              <div>Consultant: <strong>{project.supervisionConsultant?.firmName || project.consultant || 'N/A'}</strong></div>
              <div className="text-slate-500 font-mono text-[8px] pt-0.5">
                Target Date: {selectedDate} • Official Daily Register
              </div>
            </div>
          </div>
        </div>

        {/* UNIFIED DAILY WORKSPACE HEADER, REPORTING CONTEXT & HAIRLINE KPI STRIP */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 print:border-none">
          {/* 1. HEADER & PRIMARY ACTIONS */}
          <div className="px-4 py-3.5 sm:px-5 rounded-t-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                    Daily Activities &amp; Site Log
                  </h1>
                  <span className="text-slate-300 dark:text-slate-700 text-xs">·</span>
                  {saveStatus === 'saving' ? (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Saving…
                    </span>
                  ) : (
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                      <Check className="w-3 h-3" /> Synced{lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {project.name || 'Road Project'}
                  {project.contractor ? ` · ${project.contractor}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {/* Summarized Report & Workspace Tools Dropdown */}
              <div ref={headerMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsHeaderMenuOpen(prev => !prev)}
                  aria-expanded={isHeaderMenuOpen}
                  aria-haspopup="menu"
                  className="bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-medium inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Sliders className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Tools &amp; Export</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isHeaderMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isHeaderMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-40 text-xs"
                  >
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      Reports &amp; Export
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        handleDownloadDprPdf(selectedDate);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>Download DPR PDF</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        handleExportCSV();
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <DownloadCloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Export CSV Sheet</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setPrintTargetDate(selectedDate);
                        setIsPrintSpecificDayOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                      <span>Print Report…</span>
                    </button>

                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      Workspace Setup
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setIsTemplateModalOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>Activity Templates</span>
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">{templates.length}</span>
                    </button>
                    {!isReadonly && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsHeaderMenuOpen(false);
                          setIsAddSectionOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Manage Work Sections…</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setShowPartyEditor(prev => !prev);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Users className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>{showPartyEditor ? 'Hide Project Parties' : 'Edit Project Parties'}</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {!isReadonly && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveAndSyncNow}
                    className="bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    title="Save Daily Site Log & Daily Notes and sync immediately"
                  >
                    <Save className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Save &amp; Sync</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenQuickLogModal()}
                    className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-3.5 py-2 font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    title="Log a new daily construction activity or structure"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Log Activity</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 2. STREAMLINED DATE NAVIGATOR, STATUS, WEATHER & SHIFT CONTEXT */}
          <div className="px-4 py-3 sm:px-5 space-y-2.5 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Date Navigation Group */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleDateNav(-1)}
                    className="p-2 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer border-r border-slate-200 dark:border-slate-700"
                    title="Previous Day"
                    aria-label="Previous Day"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <label className="flex items-center gap-2 px-3 py-1.5 cursor-pointer">
                    <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 hidden sm:inline whitespace-nowrap">
                      {formatDisplayDate(selectedDate)}
                    </span>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={e => handleSelectDate(e.target.value)}
                      className="text-xs font-bold text-slate-900 dark:text-white bg-transparent outline-none cursor-pointer tabular-nums"
                      aria-label="Select reporting date"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDateNav(1)}
                    className="p-2 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer border-l border-slate-200 dark:border-slate-700"
                    title="Next Day"
                    aria-label="Next Day"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {selectedDate !== toLocalDateStr() && (
                  <button
                    type="button"
                    onClick={() => handleSelectDate(toLocalDateStr())}
                    className="text-xs bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Today
                  </button>
                )}

                {loggedDatesSummary.length > 0 && (
                  <select
                    value={loggedDatesSummary.some(d => d.date === selectedDate) ? selectedDate : ''}
                    onChange={e => {
                      if (e.target.value) handleSelectDate(e.target.value);
                    }}
                    aria-label="Jump to a recently logged date"
                    className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 font-medium outline-none cursor-pointer"
                  >
                    <option value="">Recent logged dates ({loggedDatesSummary.length})…</option>
                    {loggedDatesSummary.slice(0, 20).map(item => (
                      <option key={item.date} value={item.date}>
                        {item.date} ({item.count} {item.count === 1 ? 'entry' : 'entries'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Site Conditions & Parties Controls */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isNoWorkDay) {
                        setIsNoWorkDay(false);
                        scheduleResourceSync({ isNoWorkDay: false }, 'Resumed Active Workday');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                      !isNoWorkDay
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Active Day
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isNoWorkDay) {
                        setIsNoWorkDay(true);
                        scheduleResourceSync({ isNoWorkDay: true }, 'Marked Standstill Day');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                      isNoWorkDay
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Standstill
                  </button>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <select
                    value={weather}
                    onChange={e => {
                      const val = e.target.value;
                      setWeather(val);
                      scheduleResourceSync({ weather: val }, `Updated site weather to ${val}`);
                    }}
                    className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 outline-none cursor-pointer text-xs"
                    aria-label="Site Weather"
                  >
                    <option value="Sunny">Sunny</option>
                    <option value="Sunny & Cloudy">Sunny &amp; Cloudy</option>
                    <option value="Rainy">Rainy / Wet</option>
                    <option value="Overcast">Overcast</option>
                  </select>
                </div>

                <select
                  value={shift}
                  onChange={e => {
                    const val = e.target.value;
                    setShift(val);
                    scheduleResourceSync({ shift: val }, `Updated site shift to ${val}`);
                  }}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 font-semibold text-slate-800 dark:text-slate-100 outline-none cursor-pointer text-xs"
                  aria-label="Work Shift"
                >
                  <option value="Day Shift (Standard)">Day Shift</option>
                  <option value="Night Shift">Night Shift</option>
                  <option value="Extended / Overtime">Overtime</option>
                </select>
              </div>
            </div>

            {/* Collapsible Project Parties Editor */}
            <div className={`${showPartyEditor ? 'grid pt-2.5 border-t border-slate-100 dark:border-slate-800' : 'hidden print:grid'} grid-cols-1 md:grid-cols-2 gap-2.5 text-xs`}>
              {showPartyEditor && (
                <div className="md:col-span-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 print:hidden">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Contract Parties &amp; Project Title</span>
                  <button
                    type="button"
                    onClick={() => setShowPartyEditor(false)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 w-32 font-medium text-[11px]">Employer / Client:</span>
                  <input
                    value={project.client || ''}
                    onChange={e => onUpdateProject({ client: e.target.value }, 'Updated Client')}
                    placeholder="Ethiopian Road Administration (ERA)"
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 font-medium text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 w-32 font-medium text-[11px]">{consultantRoleLabel}:</span>
                  <input
                    value={project.consultant || project.supervisionConsultant?.firmName || ''}
                    onChange={e => onUpdateProject({
                      consultant: e.target.value,
                      supervisionConsultant: project.supervisionConsultant ? { ...project.supervisionConsultant, firmName: e.target.value } : undefined
                    }, 'Updated Consultant')}
                    placeholder="Supervision Consultant Firm"
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 font-medium text-xs outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 w-28 font-medium text-[11px]">Contractor:</span>
                  <input
                    value={project.contractor || ''}
                    onChange={e => onUpdateProject({ contractor: e.target.value }, 'Updated Contractor')}
                    placeholder="Contractor Name"
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 font-medium text-xs outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 w-28 font-medium text-[11px]">Project Name:</span>
                  <input
                    value={project.name || ''}
                    onChange={e => onUpdateProject({ name: e.target.value }, 'Updated Project Name')}
                    placeholder="Road Project Name"
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-900 dark:text-white font-semibold text-xs outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 3. HAIRLINE-DIVIDED 4-METRIC DAILY SNAPSHOT STRIP */}
          <div className="rounded-b-xl overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/40 dark:bg-slate-900/40 print:grid-cols-4">
            {/* Metric 1: Daily Km Accomplishment */}
            <div className="px-4 py-3 flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="daily-km-accomplishment-input" className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Daily Km Output
                </label>
                {!isReadonly && dailyKmAccomplishment.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDailyKmAccomplishment('');
                      scheduleResourceSync(
                        { dailyKmAccomplishment: '' },
                        `Cleared Daily Km Accomplishment for ${selectedDate}`
                      );
                    }}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 print:hidden cursor-pointer"
                    title="Clear daily Km entry"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15">
                <input
                  ref={dailyKmInputRef}
                  id="daily-km-accomplishment-input"
                  type="number"
                  min="0"
                  step="0.001"
                  disabled={isReadonly}
                  value={dailyKmAccomplishment}
                  onChange={e => {
                    const val = e.target.value;
                    if (val !== '' && Number(val) < 0) return;
                    setDailyKmAccomplishment(val);
                    scheduleResourceSync(
                      { dailyKmAccomplishment: val },
                      `Updated Daily Km Accomplishment for ${selectedDate}`
                    );
                  }}
                  placeholder="0.000"
                  className="w-full min-w-0 bg-transparent text-sm font-bold text-slate-900 dark:text-white tabular-nums outline-none placeholder-slate-400 disabled:opacity-70"
                />
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 pl-2 border-l border-slate-200 dark:border-slate-700 shrink-0">
                  km
                </span>
              </div>
            </div>

            {/* Metric 2: Work Logged Today */}
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className="text-left px-4 py-3 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition flex flex-col justify-between gap-1 cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Work Logged Today
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {currentActivities.length} {currentActivities.length === 1 ? 'entry' : 'entries'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {summaryStats.activeSectionsToday} active sections
                </span>
              </div>
            </button>

            {/* Metric 3: Crew, Fleet & Plants */}
            <button
              type="button"
              onClick={() => setActiveTab('resources')}
              className="text-left px-4 py-3 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition flex flex-col justify-between gap-1 cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Crew, Fleet &amp; Idle
              </span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {summaryStats.totalLaborCount} crew
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {summaryStats.activeEquipment} active ·{' '}
                  <span className={summaryStats.registeredIdleUnits > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
                    {summaryStats.registeredIdleUnits} idle
                  </span>
                  {' · '}{summaryStats.totalProductionUnits} plants
                </span>
              </div>
            </button>

            {/* Metric 4: Safety & HSE Compliance */}
            <button
              type="button"
              onClick={() => setActiveTab('safety')}
              className="text-left px-4 py-3 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition flex flex-col justify-between gap-1 cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <ShieldAlert className={`w-3.5 h-3.5 ${summaryStats.safetyIncidentCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                Safety &amp; HSE Status
              </span>
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <span className={`text-base font-bold tabular-nums ${summaryStats.safetyIncidentCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {summaryStats.safetyIncidentCount === 0
                    ? 'Zero Incidents'
                    : `${summaryStats.safetyIncidentCount} Incident${summaryStats.safetyIncidentCount > 1 ? 's' : ''}`}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Toolbox: {toolboxTalkConducted ? `Yes (${toolboxAttendees})` : 'Pending'}
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* INLINE FEEDBACK NOTICE (REPLACES BLOCKING ALERTS) */}
        {feedbackNotice && (
          <div className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-2 print:hidden ${
            feedbackNotice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}>
            <span className="font-medium">{feedbackNotice.text}</span>
            <button type="button" onClick={() => setFeedbackNotice(null)} className="p-0.5 hover:opacity-70 cursor-pointer" aria-label="Dismiss notice">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* STANDSTILL / NO WORK DAY BANNER IF TOGGLED */}
        {isNoWorkDay && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row justify-between md:items-center gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    No Construction Activity Recorded for {formatDisplayDate(selectedDate)}
                  </h3>
                  <p className="text-xs text-amber-700 dark:text-amber-300">Cumulative totals are preserved to date without daily increment.</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsNoWorkDay(false);
                  scheduleResourceSync({ isNoWorkDay: false }, 'Switched to Active Workday');
                }}
                className="text-xs bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/50 px-3 py-1.5 rounded-lg font-medium transition self-start md:self-auto cursor-pointer"
              >
                Switch to Active Workday
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <label className="block text-[11px] font-medium text-amber-900 dark:text-amber-200 mb-1">Reason for No Activity / Standstill:</label>
                <select
                  value={noWorkReason}
                  onChange={e => {
                    const val = e.target.value;
                    setNoWorkReason(val);
                    scheduleResourceSync({ noWorkReason: val }, 'Updated standstill reason');
                  }}
                  className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg p-1.5 font-medium text-slate-800 dark:text-slate-100 outline-none"
                >
                  {STANDSTILL_REASONS.map((r, i) => (
                    <option key={i} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-amber-900 dark:text-amber-200 mb-1">Observations &amp; Site Notes:</label>
                <input
                  value={noWorkNotes}
                  onChange={e => {
                    const val = e.target.value;
                    setNoWorkNotes(val);
                    scheduleResourceSync({ noWorkNotes: val }, 'Updated standstill notes');
                  }}
                  placeholder="Enter notes (e.g. 45mm rain recorded, site flooded)..."
                  className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg p-1.5 text-slate-800 dark:text-slate-100 outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* NAVIGATION TABS & WORKSPACE CONTROLS */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-2.5 print:hidden">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Daily Report Sections">
            {[
              {
                id: 'register' as const,
                label: 'Work Log',
                count: currentActivities.length > 0 ? String(currentActivities.length) : null,
                icon: <ClipboardList className="w-3.5 h-3.5 shrink-0" />
              },
              {
                id: 'resources' as const,
                label: 'Crew, Fleet & Materials',
                count: summaryStats.registeredIdleUnits > 0 ? `${summaryStats.registeredIdleUnits} idle` : null,
                countTone: 'amber' as const,
                icon: <Users className="w-3.5 h-3.5 shrink-0" />
              },
              {
                id: 'safety' as const,
                label: 'Safety & HSE',
                count: summaryStats.safetyIncidentCount > 0 ? String(summaryStats.safetyIncidentCount) : null,
                countTone: 'rose' as const,
                icon: <ShieldAlert className={`w-3.5 h-3.5 shrink-0 ${summaryStats.safetyIncidentCount > 0 ? 'text-rose-500' : ''}`} />
              },
              {
                id: 'challenges' as const,
                label: 'Notes & Tomorrow Plan',
                count: (siteChallenges.length + tomorrowPlans.length) > 0 ? String(siteChallenges.length + tomorrowPlans.length) : null,
                icon: <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              },
              {
                id: 'summary' as const,
                label: 'Summary & Calendar',
                count: null,
                icon: <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              },
              {
                id: 'all' as const,
                label: 'Full Sheet',
                count: null,
                icon: null
              }
            ].map(tab => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.count && (
                    <span className={`text-[10px] font-mono tabular-nums ${
                      isActive
                        ? 'text-white/80'
                        : tab.countTone === 'rose'
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : tab.countTone === 'amber'
                            ? 'text-amber-600 dark:text-amber-400 font-bold'
                            : 'text-slate-400 dark:text-slate-500'
                    }`}>
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {(activeTab === 'all' || activeTab === 'register') && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowActiveOnly(!showActiveOnly)}
                className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  showActiveOnly
                    ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    : 'bg-blue-600 text-white border-blue-600'
                }`}
                title="Switch between active sections today and all road/structure sections"
              >
                {showActiveOnly ? 'Active Only' : `All ${sections.length} Sections`}
              </button>

              {!isReadonly && (
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkEditMode(!isBulkEditMode);
                    if (isBulkEditMode) {
                      setSelectedRowIds([]);
                      setConfirmActionKey(null);
                    }
                  }}
                  className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer ${
                    isBulkEditMode
                      ? 'bg-amber-500 text-white border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{isBulkEditMode ? 'Exit Bulk Edit' : 'Bulk Edit'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* BULK EDIT ACTION BAR (WHEN BULK EDIT MODE ACTIVE) */}
        {isBulkEditMode && (activeTab === 'all' || activeTab === 'register') && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-xl p-3 space-y-2 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 dark:border-amber-800 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Bulk Editing Controls</span>
                </span>
                <span className="text-[11px] bg-amber-200 dark:bg-amber-900/70 text-amber-900 dark:text-amber-100 px-2 py-0.5 rounded font-semibold tabular-nums">
                  {selectedRowIds.length} of {currentActivities.length} rows selected
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className="bg-white dark:bg-slate-900 hover:bg-amber-100 dark:hover:bg-slate-800 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 px-2 py-1 rounded font-medium transition flex items-center gap-1 cursor-pointer"
                >
                  {selectedRowIds.length === currentActivities.length ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  <span>{selectedRowIds.length === currentActivities.length ? 'Deselect All' : 'Select All Rows'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsBulkEditMode(false);
                    setSelectedRowIds([]);
                    setConfirmActionKey(null);
                  }}
                  className="text-amber-800 dark:text-amber-200 hover:underline font-semibold px-2 py-1 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>

            {selectedRowIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2.5 text-xs pt-1">
                {/* Bulk Status Update */}
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium">Status:</span>
                  <select
                    value={bulkStatusValue}
                    onChange={e => setBulkStatusValue(e.target.value)}
                    className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 outline-none text-xs"
                  >
                    <option value="Completed">Completed</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Pending">Pending</option>
                    <option value="Delayed">Delayed</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyBulkStatus}
                    className="bg-amber-600 hover:bg-amber-700 text-white px-2 py-0.5 rounded text-[11px] font-semibold transition ml-1 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                {/* Bulk Side Update */}
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium">Side:</span>
                  <select
                    value={bulkSideValue}
                    onChange={e => setBulkSideValue(e.target.value)}
                    className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 outline-none text-xs"
                  >
                    <option value="Full Width">Full Width</option>
                    <option value="LHS">LHS (Left)</option>
                    <option value="RHS">RHS (Right)</option>
                    <option value="CL">CL (Center)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyBulkSide}
                    className="bg-amber-600 hover:bg-amber-700 text-white px-2 py-0.5 rounded text-[11px] font-semibold transition ml-1 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                {/* Bulk Unit Update */}
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium">Unit:</span>
                  <select
                    value={bulkUnitValue}
                    onChange={e => setBulkUnitValue(e.target.value)}
                    className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 outline-none text-xs"
                  >
                    {MEASUREMENT_UNITS.map(u => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyBulkUnit}
                    className="bg-purple-600 hover:bg-purple-700 text-white px-2 py-0.5 rounded text-[11px] font-semibold transition ml-1 cursor-pointer"
                  >
                    Apply Unit
                  </button>
                </div>

                {/* Bulk Set Quantity / Daily Value */}
                <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1">
                  <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium">Output:</span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 0.25"
                    value={bulkQuantityValue}
                    onChange={e => setBulkQuantityValue(e.target.value)}
                    className="w-16 bg-transparent outline-none font-bold text-blue-700 dark:text-blue-400 px-1 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkQuantity}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer"
                  >
                    Apply Qty
                  </button>
                </div>

                {/* Bulk Delete Selected (2-Step Inline Confirm) */}
                {confirmActionKey === 'bulk_delete' ? (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer"
                    >
                      Confirm Delete ({selectedRowIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmActionKey(null)}
                      className="px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmActionKey('bulk_delete')}
                    className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Selected ({selectedRowIds.length})</span>
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-amber-800 dark:text-amber-300 italic">
                Check boxes in the table rows below to apply changes across multiple activities at once.
              </p>
            )}
          </div>
        )}

        {/* 1. WORK REGISTER TABLE (SEARCH + STATUS FILTER + STRUCTURED SUMMARY) */}
        <div className={(activeTab === 'all' || activeTab === 'register') ? 'space-y-5' : 'hidden print:block space-y-5'}>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  1. Work Register &amp; Daily Execution Summary
                </h3>
                <span className="text-slate-300 dark:text-slate-700 text-xs">·</span>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {currentActivities.length} {currentActivities.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {/* Filter by Activity */}
                <select
                  value={workRegisterActivityFilter}
                  onChange={e => setWorkRegisterActivityFilter(e.target.value)}
                  className="py-1 px-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                  aria-label="Filter by Work Activity"
                >
                  <option value="ALL">All Activities</option>
                  {sections.map(s => (
                    <option key={`act-filter-${s.id}`} value={s.id}>
                      {s.customLabel || s.id}. {s.name}
                    </option>
                  ))}
                </select>

                {/* Filter by Status */}
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 focus-within:border-blue-500">
                  <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={workRegisterStatusFilter}
                    onChange={e => setWorkRegisterStatusFilter(e.target.value)}
                    className="text-xs bg-transparent text-slate-800 dark:text-slate-100 font-medium outline-none cursor-pointer"
                    aria-label="Filter by Status"
                  >
                    <option value="ALL" className="dark:bg-slate-900">All Statuses ({currentActivities.length})</option>
                    <option value="Completed" className="dark:bg-slate-900">
                      Completed ({currentActivities.filter(a => matchesActivityStatusFilter(a, 'Completed')).length})
                    </option>
                    <option value="In Progress" className="dark:bg-slate-900">
                      In Progress ({currentActivities.filter(a => matchesActivityStatusFilter(a, 'In Progress')).length})
                    </option>
                    <option value="Delayed" className="dark:bg-slate-900">
                      Delayed ({currentActivities.filter(a => matchesActivityStatusFilter(a, 'Delayed')).length})
                    </option>
                    <option value="Pending" className="dark:bg-slate-900">
                      Pending ({currentActivities.filter(a => matchesActivityStatusFilter(a, 'Pending')).length})
                    </option>
                    <option value="Approved" className="dark:bg-slate-900">Approved</option>
                    <option value="Draft" className="dark:bg-slate-900">Draft</option>
                    <option value="Submitted" className="dark:bg-slate-900">Submitted</option>
                  </select>
                  {workRegisterStatusFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setWorkRegisterStatusFilter('ALL')}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="Reset status filter"
                      aria-label="Reset status filter"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Search Work Register */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Filter section, station, work..."
                    className="pl-8 pr-7 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 w-44"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      title="Clear search"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {!isReadonly && currentActivities.length > 0 && (
                  confirmActionKey === 'clear_day' ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = latestStateRef.current.activities.filter(a => a.date !== selectedDate);
                          setConfirmActionKey(null);
                          triggerDebouncedSave(updated, 'Cleared all activities for the day');
                        }}
                        className="text-[11px] bg-rose-600 hover:bg-rose-700 text-white px-2 py-0.5 rounded font-semibold cursor-pointer"
                      >
                        Confirm Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey(null)}
                        className="text-[11px] text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmActionKey('clear_day')}
                      className="text-[11px] text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear Day
                    </button>
                  )
                )}
              </div>
            </div>

            {/* BOQ Quantity Variance Warning Alert Banner */}
            {activitiesExceedingBoq.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold uppercase tracking-wide text-amber-950 dark:text-amber-100">
                      BOQ Quantity Variance Warning ({activitiesExceedingBoq.length} item{activitiesExceedingBoq.length > 1 ? 's' : ''}):
                    </span>
                    <span className="text-[11px] text-amber-800 dark:text-amber-300">
                      Entered actual quantity exceeds the project Bill of Quantities (BOQ) design quantity by more than 20%:
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {activitiesExceedingBoq.map((item, idx) => (
                      <span key={idx} className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded px-2 py-0.5 font-mono text-[11px] text-amber-900 dark:text-amber-200 tabular-nums">
                        <strong>{item.secName || item.act.activityType}:</strong> Entered {item.qty} {item.act.unit || ''} vs BOQ {item.boqInfo.boqDesignQty} {item.boqInfo.boqUnit} (
                        <span className="font-bold text-rose-700 dark:text-rose-400">+{item.boqInfo.variancePct}%</span>)
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* UNIFIED QUICK-ADD BAR (5-MODE TYPE SWITCHER + 1-LINE FORM) */}
            {!isReadonly && allQuickSections.length > 0 && (() => {
              const inlineStructKey = getStructureKeyForSection(inlineQuickSectionId);
              const inlineStageList = inlineStructKey ? STRUCTURE_STAGE_LABELS[inlineStructKey] : [];
              const inlineSubmitLabel =
                inlineStructKey === 'pipe' ? 'Add Pipe' :
                inlineStructKey === 'box' ? 'Add Box Culvert' :
                inlineStructKey === 'slab' ? 'Add Slab Culvert' :
                inlineStructKey === 'bridge' ? 'Add Bridge' :
                'Add Row';

              const quickModes: Array<{ key: 'road' | SubTableKey; label: string; sectionId: string }> = [
                { key: 'road', label: 'Roadwork', sectionId: lastRoadworkSectionIdRef.current || roadworkSections[0]?.id || '1' },
                { key: 'pipe', label: 'RCP Pipe', sectionId: '14' },
                { key: 'box', label: 'Box Culvert', sectionId: '15' },
                { key: 'slab', label: 'Slab Culvert', sectionId: '16' },
                { key: 'bridge', label: 'Bridge', sectionId: '17' }
              ];
              const activeModeKey: 'road' | SubTableKey = inlineStructKey || 'road';

              return (
                <div className="px-4 py-3 bg-slate-50/50 dark:bg-slate-800/25 border-b border-slate-200 dark:border-slate-800 space-y-2.5 print:hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200/80 dark:border-slate-700/80">
                      {quickModes.map(mode => {
                        const isModeActive = activeModeKey === mode.key;
                        return (
                          <button
                            key={`quick-mode-${mode.key}`}
                            type="button"
                            onClick={() => {
                              setInlineQuickSectionId(mode.sectionId);
                              if (mode.key !== 'road') {
                                const nextIncomplete = getIncompleteStructureStations(
                                  activities,
                                  mode.key,
                                  selectedDate,
                                  project.structureStageWeights?.[mode.key]
                                );
                                if (nextIncomplete.length > 0) {
                                  setInlineQuickStationMode('existing');
                                  setInlineQuickFrom(nextIncomplete[0].location);
                                  setInlineQuickStage(nextIncomplete[0].incompleteStages[0]?.label || STRUCTURE_STAGE_LABELS[mode.key][0]);
                                } else {
                                  setInlineQuickStationMode('new');
                                  setInlineQuickFrom('');
                                  setInlineQuickStage(STRUCTURE_STAGE_LABELS[mode.key][0]);
                                }
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                              isModeActive
                                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-slate-200 dark:border-slate-700'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                      {inlineStructKey
                        ? inlineIncompleteStations.length > 0
                          ? `${inlineIncompleteStations.length} incomplete ${inlineIncompleteStations.length === 1 ? 'station' : 'stations'} available to update, or add new`
                          : 'Enter a new station & stage progress to log and expand table below'
                        : 'Select roadwork section, chainage, and daily output'}
                    </span>
                  </div>

                  <form
                    onSubmit={handleInlineQuickAdd}
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      inlineStructKey
                        ? 'lg:grid-cols-[minmax(220px,1.5fr)_minmax(190px,1.1fr)_100px_auto]'
                        : 'lg:grid-cols-[minmax(190px,1.2fr)_minmax(180px,1.5fr)_minmax(150px,1fr)_96px_auto]'
                    } items-center gap-2 text-xs`}
                  >
                    {!inlineStructKey && (
                      <select
                        value={inlineQuickSectionId}
                        onChange={e => setInlineQuickSectionId(e.target.value)}
                        aria-label="Roadwork Section for quick add"
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                      >
                        {roadworkSections.map(s => (
                          <option key={`inline-sec-${s.id}`} value={s.id}>
                            {s.customLabel || s.id}. {s.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {inlineStructKey ? (() => {
                      const activeInlineStation =
                        inlineQuickStationMode === 'existing'
                          ? inlineIncompleteStations.find(
                              s => normalizeLocationKey(s.location) === normalizeLocationKey(inlineQuickFrom)
                            )
                          : undefined;
                      const stageChoices = activeInlineStation
                        ? activeInlineStation.incompleteStages.map(st => ({
                            value: st.label,
                            label: `${st.label} (${st.pct}%)`
                          }))
                        : inlineStageList.map(st => ({ value: st, label: st }));

                      return (
                        <>
                          {inlineIncompleteStations.length > 0 && inlineQuickStationMode === 'existing' ? (
                            <select
                              value={activeInlineStation?.location || inlineIncompleteStations[0]?.location || ''}
                              onChange={e => {
                                const val = e.target.value;
                                if (val === '__NEW__') {
                                  setInlineQuickStationMode('new');
                                  setInlineQuickFrom('');
                                  setInlineQuickStage(inlineStageList[0] || '');
                                  return;
                                }
                                setInlineQuickStationMode('existing');
                                setInlineQuickFrom(val);
                                const chosen = inlineIncompleteStations.find(
                                  s => normalizeLocationKey(s.location) === normalizeLocationKey(val)
                                );
                                if (chosen?.incompleteStages[0]) {
                                  setInlineQuickStage(chosen.incompleteStages[0].label);
                                }
                              }}
                              aria-label="Select incomplete structure station"
                              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                            >
                              {inlineIncompleteStations.map(st => (
                                <option key={`inline-inc-${normalizeLocationKey(st.location)}`} value={st.location}>
                                  {st.location} ({st.toDatePct.toFixed(0)}% done)
                                </option>
                              ))}
                              <option value="__NEW__">+ Add new station…</option>
                            </select>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={inlineQuickFrom}
                                onChange={e => setInlineQuickFrom(e.target.value)}
                                placeholder={`New station (${getStructurePlaceholder(inlineStructKey)})`}
                                aria-label="New structure location or station"
                                className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                              />
                              {inlineIncompleteStations.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const first = inlineIncompleteStations[0];
                                    setInlineQuickStationMode('existing');
                                    setInlineQuickFrom(first.location);
                                    if (first.incompleteStages[0]) {
                                      setInlineQuickStage(first.incompleteStages[0].label);
                                    }
                                  }}
                                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                                  title="Select from incomplete added stations"
                                >
                                  Existing ({inlineIncompleteStations.length})
                                </button>
                              )}
                            </div>
                          )}

                          <select
                            value={inlineQuickStage || stageChoices[0]?.value || ''}
                            onChange={e => setInlineQuickStage(e.target.value)}
                            aria-label="Construction stage"
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                          >
                            {stageChoices.map(st => (
                              <option key={`inline-stage-${st.value}`} value={st.value}>
                                Stage: {st.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                            value={inlineQuickStagePct}
                            onChange={e => setInlineQuickStagePct(e.target.value)}
                            placeholder="Stage %"
                            aria-label="Stage progress percentage"
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                          />
                        </>
                      );
                    })() : (
                      <>
                        <input
                          type="text"
                          value={inlineQuickDesc}
                          onChange={e => setInlineQuickDesc(e.target.value)}
                          placeholder="Work description (optional)…"
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                        />
                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                          <input
                            type="text"
                            value={inlineQuickFrom}
                            onChange={e => setInlineQuickFrom(e.target.value)}
                            placeholder="From 210+000"
                            aria-label="From station"
                            className="w-full min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                          />
                          <span className="text-slate-400 font-semibold">–</span>
                          <input
                            type="text"
                            value={inlineQuickTo}
                            onChange={e => setInlineQuickTo(e.target.value)}
                            placeholder="To 210+200"
                            aria-label="To station"
                            className="w-full min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                          />
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={inlineQuickQty}
                          onChange={e => setInlineQuickQty(e.target.value)}
                          placeholder={`Qty (${getDefaultUnit(inlineQuickSectionId)})`}
                          aria-label="Quantity executed"
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
                        />
                      </>
                    )}

                    <button
                      type="submit"
                      className="bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white rounded-lg px-3.5 py-1.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{inlineSubmitLabel}</span>
                    </button>
                  </form>
                </div>
              );
            })()}

            {/* CLEAN MINIMAL EMPTY STATE WHEN NO WORK LOGGED TODAY */}
            {showEmptyGuide && (
              <div className="py-10 px-6 text-center space-y-4 border-b border-slate-200 dark:border-slate-800 print:hidden">
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    No activities logged for {formatDisplayDate(selectedDate)}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Choose Roadwork or a Structure in the bar above, or load a saved template.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {!isReadonly && (
                    <button
                      type="button"
                      onClick={() => handleOpenQuickLogModal()}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Log Activity</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowActiveOnly(false)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Show All Sections
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsTemplateModalOpen(true)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Templates
                  </button>
                </div>
              </div>
            )}

            <div ref={workRegScrollRef} className={`overflow-x-auto ${showEmptyGuide ? 'hidden print:block' : ''}`}>
              <table
                className="min-w-full table-fixed text-xs text-left border-collapse"
                style={{ width: `${totalWorkRegTableWidth}px` }}
              >
                <colgroup>
                  {isBulkEditMode && <col style={{ width: '40px' }} />}
                  {WORK_REG_COL_META.map(col => (
                    <col key={col.key} style={{ width: `${workRegColWidths[col.key]}px` }} />
                  ))}
                  {!isReadonly && <col style={{ width: '80px' }} />}
                </colgroup>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                    {isBulkEditMode && (
                      <th className="p-2.5 text-center border-r border-slate-200 dark:border-slate-700 print:hidden">
                        <input
                          type="checkbox"
                          checked={selectedRowIds.length > 0 && selectedRowIds.length === currentActivities.length}
                          onChange={handleToggleSelectAll}
                          className="rounded cursor-pointer"
                        />
                      </th>
                    )}
                    {[
                      { key: 'section' as WorkRegColKey, label: 'Activity Section', align: 'text-left' },
                      { key: 'description' as WorkRegColKey, label: 'Description of Work', align: 'text-left' },
                      { key: 'station' as WorkRegColKey, label: 'Station (From – To)', align: 'text-center' },
                      { key: 'side' as WorkRegColKey, label: 'Side', align: 'text-center' },
                      { key: 'unit' as WorkRegColKey, label: 'Unit', align: 'text-center text-purple-700 dark:text-purple-300 font-bold' },
                      { key: 'dailyQty' as WorkRegColKey, label: 'Daily Qty', align: 'text-center' },
                      { key: 'previousTotal' as WorkRegColKey, label: 'Previous Total', align: 'text-center text-slate-500 dark:text-slate-400' },
                      { key: 'dailyExecuted' as WorkRegColKey, label: 'Daily Executed', align: 'text-center text-blue-700 dark:text-blue-400' },
                      { key: 'cumulative' as WorkRegColKey, label: 'Cumulative (To Date)', align: 'text-center text-rose-600 dark:text-rose-400 font-bold' },
                      { key: 'remarks' as WorkRegColKey, label: 'Remarks & Observations', align: 'text-left text-slate-700 dark:text-slate-200 font-bold' },
                      { key: 'status' as WorkRegColKey, label: 'Status', align: 'text-center text-emerald-700 dark:text-emerald-400 font-bold' }
                    ].map(col => (
                      <th
                        key={col.key}
                        className={`p-2.5 border-r border-slate-200 dark:border-slate-700 relative group/col select-none ${col.align}`}
                      >
                        <span className="block truncate pr-1.5" title={col.label}>
                          {col.label}
                        </span>
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          title="Drag to resize column (double-click to reset)"
                          onMouseDown={e => startRegColResize(col.key, e)}
                          onDoubleClick={() => updateRegColWidth(col.key, DEFAULT_WORK_REG_COL_WIDTHS[col.key])}
                          className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                            resizingRegCol === col.key
                              ? 'bg-blue-500/30'
                              : 'hover:bg-blue-400/20'
                          }`}
                        >
                          <span
                            className={`w-[2px] h-4 rounded-full transition-colors ${
                              resizingRegCol === col.key
                                ? 'bg-blue-600 h-full'
                                : 'bg-transparent group-hover/col:bg-blue-400/80'
                            }`}
                          />
                        </div>
                      </th>
                    ))}
                    {!isReadonly && <th className="p-2.5 text-center print:hidden">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sections.filter(sec => !sec.isSpecial && !['14', '15', '16', '17', '14.1', '14.2'].includes(sec.id)).length > 0 ? sections.filter(sec => !sec.isSpecial && !['14', '15', '16', '17', '14.1', '14.2'].includes(sec.id)).map((sec, secIdx) => {
                    if (workRegisterActivityFilter !== 'ALL' && sec.id !== workRegisterActivityFilter) {
                      return null;
                    }

                    const rawSecActivities = currentActivities.filter(a => {
                      if (sec.id === '18') {
                        return a.activityType === '18' || (a.activityType === '16' && !a.slabCulvertLocation);
                      }
                      return a.activityType === sec.id;
                    });

                    const secActivities = rawSecActivities.filter(a =>
                      matchesActivityStatusFilter(a, workRegisterStatusFilter)
                    );
                    const totals = getSectionCumulativeTotals(sec.id);
                    const defaultUnit = getDefaultUnit(sec.id);

                    if (showActiveOnly && secActivities.length === 0) return null;

                    const normalizedSearch = searchQuery.trim().toLowerCase();
                    if (normalizedSearch) {
                      const matchesSection =
                        sec.id.toLowerCase().includes(normalizedSearch) ||
                        sec.name.toLowerCase().includes(normalizedSearch);
                      const matchesEntry = secActivities.some(a =>
                        (a.description || '').toLowerCase().includes(normalizedSearch) ||
                        (a.startStationKm || '').toLowerCase().includes(normalizedSearch) ||
                        (a.endStationKm || '').toLowerCase().includes(normalizedSearch)
                      );
                      if (!matchesSection && !matchesEntry) return null;
                    }

                    return (
                      <React.Fragment key={`sec_${sec.id}_${secIdx}`}>
                        {/* Section Header Row (single full-width banner without column dividers) */}
                        <tr className="bg-slate-100/80 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 transition font-medium group">
                          <td
                            colSpan={(isBulkEditMode ? 1 : 0) + WORK_REG_COL_META.length + (!isReadonly ? 1 : 0)}
                            className="px-3 py-2 text-slate-900 dark:text-slate-100 font-bold"
                          >
                            <div className="flex flex-wrap items-center gap-3">
                              <span className="whitespace-nowrap">{sec.customLabel || sec.id}. {sec.name}</span>
                              {!isReadonly && (
                                <div className="flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition print:hidden shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleAddRowAt(sec.id)}
                                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:text-blue-800 font-bold flex items-center gap-0.5 px-1.5 py-0.5 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-800 cursor-pointer"
                                    title="Add work row to this section"
                                  >
                                    <Plus className="w-3 h-3" /> Add
                                  </button>

                                  {confirmActionKey === `del_sec_${sec.id}` ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSection(sec.id)}
                                        className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded font-bold cursor-pointer"
                                      >
                                        Remove
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmActionKey(null)}
                                        className="text-[10px] text-slate-500 dark:text-slate-300 hover:underline cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmActionKey(`del_sec_${sec.id}`)}
                                      className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                      title={`Delete activity "${sec.name}" from report`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                              {secActivities.length === 0 && (
                                <span className="text-[11px] font-normal italic text-slate-400 dark:text-slate-500">
                                  · No work executed today
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Section Entry Rows */}
                        {secActivities.map((act, actIdx) => {
                          const currentUnit = act.unit || defaultUnit;
                          return (
                            <tr key={`act-${sec.id}-${act.id}-${actIdx}`} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-slate-800 dark:text-slate-100 ${selectedRowIds.includes(act.id) ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''}`}>
                              {isBulkEditMode && (
                                <td className="p-2 text-center border-r border-slate-200 dark:border-slate-700 print:hidden">
                                  <input
                                    type="checkbox"
                                    checked={selectedRowIds.includes(act.id)}
                                    onChange={() => handleToggleSelectRow(act.id)}
                                    className="rounded cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 text-[10px] pl-4">
                                ↳ Entry
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                                {sec.id === '5' && (
                                  <div className="mb-1 flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">Layer:</span>
                                    <select
                                      value={act.layerName || 'Layer 1'}
                                      disabled={isReadonly}
                                      onChange={e => handleCellUpdate(act.id, 'layerName', e.target.value)}
                                      className="bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 rounded px-1.5 py-0.5 text-[11px] font-semibold outline-none cursor-pointer"
                                      aria-label="Embankment Layer"
                                    >
                                      {Array.from({ length: 20 }, (_, i) => i + 1).map(n => (
                                        <option key={n} value={`Layer ${n}`}>Embankment Layer {n}</option>
                                      ))}
                                      <option value="Selected Fill">Selected Fill</option>
                                      <option value="Rock Fill">Rock Fill</option>
                                    </select>
                                  </div>
                                )}
                                <input
                                  value={act.description || ''}
                                  disabled={isReadonly}
                                  onChange={e => handleCellUpdate(act.id, 'description', e.target.value)}
                                  placeholder="Work scope & execution description..."
                                  className="w-full bg-transparent px-1.5 py-0.5 text-xs outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                                />
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
                                  <input
                                    value={act.startStationKm || ''}
                                    disabled={isReadonly}
                                    onChange={e => handleCellUpdate(act.id, 'startStationKm', e.target.value)}
                                    placeholder="From 210+000"
                                    aria-label="From station"
                                    title="From Station"
                                    className="w-full min-w-0 text-center bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 focus:border-blue-500 px-1 py-0.5 text-[11px] font-mono outline-none focus:bg-white dark:focus:bg-slate-900 rounded print:border-none print:bg-transparent print:placeholder:text-transparent"
                                  />
                                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold select-none">–</span>
                                  <input
                                    value={act.endStationKm || ''}
                                    disabled={isReadonly}
                                    onChange={e => handleCellUpdate(act.id, 'endStationKm', e.target.value)}
                                    placeholder="To 210+250"
                                    aria-label="To station"
                                    title="To Station"
                                    className="w-full min-w-0 text-center bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 focus:border-blue-500 px-1 py-0.5 text-[11px] font-mono outline-none focus:bg-white dark:focus:bg-slate-900 rounded print:border-none print:bg-transparent print:placeholder:text-transparent"
                                  />
                                </div>
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                                <select
                                  value={act.side || 'Full Width'}
                                  disabled={isReadonly}
                                  onChange={e => handleCellUpdate(act.id, 'side', e.target.value)}
                                  className="w-full text-center bg-transparent text-xs font-semibold outline-none cursor-pointer"
                                >
                                  <option value="Full Width">Full Width</option>
                                  <option value="LHS">LHS</option>
                                  <option value="RHS">RHS</option>
                                  <option value="CL">CL</option>
                                </select>
                              </td>

                              {/* SELECTABLE MEASUREMENT UNIT DROPDOWN */}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                                <select
                                  value={currentUnit}
                                  disabled={isReadonly}
                                  onChange={e => handleCellUpdate(act.id, 'unit', e.target.value)}
                                  className="w-full text-center bg-purple-50 dark:bg-purple-950/50 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800 rounded px-1 py-0.5 font-bold text-xs outline-none cursor-pointer"
                                  title="Select Measurement Unit"
                                >
                                  {MEASUREMENT_UNITS.map(u => (
                                    <option key={u} value={u}>{u}</option>
                                  ))}
                                </select>
                              </td>

                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                                <input
                                  type="number"
                                  disabled={isReadonly}
                                  value={act.metricM || act.layerProgress || act.pcsThisDay || 0}
                                  onChange={e => handleCellUpdate(act.id, 'metricM', parseFloat(e.target.value) || 0)}
                                  className="w-full text-center bg-transparent px-1 py-0.5 text-xs font-semibold tabular-nums outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                                />
                              </td>
                              <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                                {totals.previous.toFixed(2)} {currentUnit}
                              </td>
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center text-blue-700 dark:text-blue-400 font-bold">
                                <div className="flex items-center justify-center gap-1">
                                  <input
                                    type="number"
                                    disabled={isReadonly}
                                    value={sec.id === '13' ? (act.pcsThisDay ?? act.metricKm ?? 0) : (act.metricKm || act.metricM3 || act.bridgeDailyProgress || 0)}
                                    onChange={e => handleCellUpdate(act.id, 'metricKm', parseFloat(e.target.value) || 0)}
                                    className="w-full min-w-0 flex-1 text-center bg-transparent px-1 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-400 tabular-nums outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                                  />
                                  <span className="text-[10px] text-slate-400 font-normal">{currentUnit}</span>
                                </div>
                              </td>
                              <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                                {(totals.previous + (sec.id === '13' ? (Number(act.pcsThisDay) || Number(act.metricKm) || 0) : (Number(act.metricKm) || Number(act.metricM3) || 0))).toFixed(2)} {currentUnit}
                              </td>

                              {/* REMARKS & OBSERVATIONS INPUT CELL */}
                              <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                                <input
                                  value={act.remarks || ''}
                                  disabled={isReadonly}
                                  onChange={e => handleCellUpdate(act.id, 'remarks', e.target.value)}
                                  placeholder="Specific remarks, notes or observations..."
                                  className="w-full bg-transparent px-1.5 py-0.5 text-xs outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-700 dark:text-slate-200"
                                />
                              </td>

                              {/* TASK STATUS SELECTOR */}
                              <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center align-middle">
                                {(() => {
                                  const effectiveStatus = getEffectiveTaskStatus(act);
                                  const statusColorClass =
                                    effectiveStatus === 'Completed'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                      : effectiveStatus === 'In Progress'
                                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                                        : effectiveStatus === 'Delayed'
                                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600';
                                  return (
                                    <select
                                      value={effectiveStatus}
                                      disabled={isReadonly}
                                      onChange={e => handleCellUpdate(act.id, 'status', e.target.value)}
                                      aria-label={`Status for ${act.description || act.activityName || 'activity'}`}
                                      className={`w-full px-2 py-1 rounded-lg text-[11px] font-semibold border outline-none cursor-pointer transition ${statusColorClass}`}
                                    >
                                      <option value="Pending" className="dark:bg-slate-900">Pending</option>
                                      <option value="In Progress" className="dark:bg-slate-900">In Progress</option>
                                      <option value="Completed" className="dark:bg-slate-900">Completed</option>
                                      <option value="Delayed" className="dark:bg-slate-900">Delayed</option>
                                    </select>
                                  );
                                })()}
                              </td>

                              {!isReadonly && (
                                <td className="p-1.5 text-center print:hidden">
                                  {confirmActionKey === `del_row_${act.id}` ? (
                                    <div className="flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRow(act.id)}
                                        className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded font-semibold cursor-pointer"
                                      >
                                        Del
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmActionKey(null)}
                                        className="text-[10px] text-slate-500 dark:text-slate-300 hover:underline cursor-pointer"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-center gap-1">
                                      {(() => {
                                        const assignedEq = act.equipmentList || [];
                                        const eqCount = assignedEq.length;
                                        const eqTooltip = eqCount > 0
                                          ? `Assigned Equipment (${eqCount}): ${assignedEq.map(e => e.plateNumber || e.name).filter(Boolean).join(', ')}`
                                          : 'Assign registered equipment (Plate No.) to this activity';
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingActivity({ ...act });
                                              setModalEquipPlate('');
                                              setModalEquipSubActivity(
                                                act.pipeSelectedStage ||
                                                act.boxCulvertSelectedStage ||
                                                act.slabCulvertSelectedStage ||
                                                act.bridgeSelectedStage ||
                                                act.description ||
                                                ''
                                              );
                                              setIsResourceModalOpen(true);
                                            }}
                                            title={eqTooltip}
                                            className={`px-1.5 py-0.5 rounded flex items-center gap-1 text-[10px] font-semibold cursor-pointer transition ${
                                              eqCount > 0
                                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                                            }`}
                                          >
                                            <Truck className="w-3 h-3 shrink-0" />
                                            <span>{eqCount > 0 ? eqCount : 'Assign'}</span>
                                          </button>
                                        );
                                      })()}
                                      <button
                                        type="button"
                                        onClick={() => setConfirmActionKey(`del_row_${act.id}`)}
                                        title="Delete Row"
                                        className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}

                        {/* Section Total Row if entries exist */}
                        {secActivities.length > 0 && (
                          <tr className="bg-slate-50/80 dark:bg-slate-800/50 font-semibold text-[11px] text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                            {isBulkEditMode && <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 print:hidden"></td>}
                            <td colSpan={6} className="p-1.5 pl-4 border-r border-slate-200 dark:border-slate-700 uppercase text-[10px] text-slate-500 dark:text-slate-400">
                              <div className="flex items-center justify-between gap-2">
                                <span>Total {sec.name} (Previous + Current Date)</span>
                                {!isReadonly && (
                                  confirmActionKey === `clr_sec_${sec.id}` ? (
                                    <span className="inline-flex items-center gap-1.5 print:hidden">
                                      <button
                                        type="button"
                                        onClick={() => handleClearSectionEntries(sec.id)}
                                        className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded font-semibold cursor-pointer normal-case"
                                      >
                                        Confirm Clear
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmActionKey(null)}
                                        className="text-[10px] text-slate-500 dark:text-slate-300 hover:underline cursor-pointer normal-case"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmActionKey(`clr_sec_${sec.id}`)}
                                      className="text-[10px] text-rose-500 hover:text-rose-700 font-normal hover:underline print:hidden cursor-pointer normal-case"
                                    >
                                      Clear section rows
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                            <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 tabular-nums">
                              {totals.previous.toFixed(2)} {defaultUnit}
                            </td>
                            <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 font-bold tabular-nums">
                              {totals.current.toFixed(2)} {defaultUnit}
                            </td>
                            <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                              {totals.cumulative.toFixed(2)} {defaultUnit}
                            </td>
                            <td colSpan={2} className={`p-1.5 ${!isReadonly ? 'border-r border-slate-200 dark:border-slate-700' : ''}`}></td>
                            {!isReadonly && <td className="p-1.5 print:hidden"></td>}
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  }) : (
                    <tr>
                      <td colSpan={(isBulkEditMode ? 1 : 0) + WORK_REG_COL_META.length + (!isReadonly ? 1 : 0)} className="p-4 text-center text-slate-500 dark:text-slate-400 space-y-2">
                        <p className="font-semibold text-xs">All activity sections have been deleted.</p>
                        <button
                          type="button"
                          onClick={handleRestoreAllStandardSections}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 mx-auto cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore All {WORK_SECTIONS.length} Standard ERA Activities</span>
                        </button>
                      </td>
                    </tr>
                  )}
                  {showActiveOnly &&
                    sections.filter(sec => !sec.isSpecial && !['14', '15', '16', '17', '14.1', '14.2'].includes(sec.id)).length > 0 &&
                    (workRegisterStatusFilter !== 'ALL' || workRegisterActivityFilter !== 'ALL' || Boolean(searchQuery.trim())) &&
                    sections
                      .filter(sec => !sec.isSpecial && !['14', '15', '16', '17', '14.1', '14.2'].includes(sec.id))
                      .every(sec => {
                        if (workRegisterActivityFilter !== 'ALL' && sec.id !== workRegisterActivityFilter) return true;
                        const rawSec = currentActivities.filter(a =>
                          sec.id === '18'
                            ? a.activityType === '18' || (a.activityType === '16' && !a.slabCulvertLocation)
                            : a.activityType === sec.id
                        );
                        const matched = rawSec.filter(a => matchesActivityStatusFilter(a, workRegisterStatusFilter));
                        return matched.length === 0;
                      }) && (
                      <tr>
                        <td colSpan={(isBulkEditMode ? 1 : 0) + WORK_REG_COL_META.length + (!isReadonly ? 1 : 0)} className="p-6 text-center text-slate-500 dark:text-slate-400 space-y-2 print:hidden">
                          <p className="font-semibold text-xs text-slate-700 dark:text-slate-200">
                            No roadwork entries match the selected filters
                            {workRegisterStatusFilter !== 'ALL' ? ` (Status: ${workRegisterStatusFilter})` : ''}.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setWorkRegisterStatusFilter('ALL');
                              setWorkRegisterActivityFilter('ALL');
                              setSearchQuery('');
                            }}
                            className="px-3 py-1.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reset Filters</span>
                          </button>
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>
            {!showEmptyGuide && (
              <HorizontalScrollBar targetRef={workRegScrollRef} label="work register" />
            )}
          </div>

          {/* SEPARATE STRUCTURE SUB-REGISTER TABLES (14. RCP Pipe, 15. Box Culvert, 16. Slab Culvert, 17. Bridge) */}
          <SpecialStructuresStandaloneTables
            project={project}
            onUpdateProject={onUpdateProject}
            selectedDate={selectedDate}
            activities={activities}
            currentActivities={currentActivities}
            sections={sections}
            isReadonly={isReadonly}
            isBulkEditMode={isBulkEditMode}
            selectedRowIds={selectedRowIds}
            handleToggleSelectRow={handleToggleSelectRow}
            handleCellUpdate={handleCellUpdate}
            handleDeleteRow={handleDeleteRow}
            handleAddRowAt={handleAddRowAt}
            handleDeleteSection={handleDeleteSection}
            handleClearSectionEntries={handleClearSectionEntries}
            setEditingActivity={setEditingActivity}
            setIsResourceModalOpen={setIsResourceModalOpen}
            triggerDebouncedSave={triggerDebouncedSave}
            workRegisterActivityFilter={workRegisterActivityFilter}
            workRegisterStatusFilter={workRegisterStatusFilter}
            searchQuery={searchQuery}
            showActiveOnly={showActiveOnly}
            hiddenStructureViews={hiddenStructureViews}
            toggleStructureVisibility={toggleStructureVisibility}
            toggleAllStructuresVisibility={toggleAllStructuresVisibility}
          />
        </div>

        {/* 2. CREW, FLEET & PLANT (LABOR ROSTER, EQUIPMENT FLEET, MATERIALS TRACKER & PLANT PRODUCTION) */}
        <div className={(activeTab === 'all' || activeTab === 'resources') ? 'space-y-4' : 'hidden print:block space-y-4'}>
          {/* 2.1 Daily Labor Deployment Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Daily Labor Deployment (Site Workforce Roster)
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className="text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {summaryStats.totalLaborCount} Total Crew
                </span>
              </div>
              {!isReadonly && (
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      const list = [...laborSummary, { category: 'Specialty Subcontractor Crew', count: 0 }];
                      setLaborSummary(list);
                      scheduleResourceSync({ laborSummary: list }, 'Added labor role category');
                    }}
                    className="text-xs text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 font-semibold px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 transition cursor-pointer"
                  >
                    + Add Role
                  </button>
                  {laborSummary.length > 0 && (
                    confirmActionKey === 'reset_labor' ? (
                      <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Reset all counts?</span>
                        <button
                          type="button"
                          onClick={() => {
                            const cleared = createDefaultLaborSummary();
                            setLaborSummary(cleared);
                            scheduleResourceSync({ laborSummary: cleared }, 'Reset daily labor headcounts to zero');
                            setConfirmActionKey(null);
                          }}
                          className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('reset_labor')}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium px-2 py-1 cursor-pointer"
                        title="Reset labor counts"
                      >
                        Reset Counts
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <div ref={laborScrollRef} className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                    <th className="p-2 border-r border-slate-200 dark:border-slate-700">Workforce Role / Category</th>
                    <th className="p-2 w-28 text-center border-r border-slate-200 dark:border-slate-700">Headcount</th>
                    <th className="p-2 w-24 text-center border-r border-slate-200 dark:border-slate-700">Share (%)</th>
                    {!isReadonly && <th className="p-2 w-10 text-center print:hidden"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {laborSummary.map((lab, idx) => {
                    const pct = summaryStats.totalLaborCount > 0
                      ? Math.round(((Number(lab.count) || 0) / summaryStats.totalLaborCount) * 100)
                      : 0;
                    return (
                      <tr key={`${lab.category}_${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 font-medium">
                          <input
                            value={lab.category}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = laborSummary.map((item, i) => i === idx ? { ...item, category: e.target.value } : item);
                              setLaborSummary(list);
                              scheduleResourceSync({ laborSummary: list }, 'Updated labor role name');
                            }}
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-800 dark:text-slate-100 font-medium"
                          />
                        </td>
                        <td className="p-1.5 text-center border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="number"
                            min={0}
                            disabled={isReadonly}
                            value={lab.count}
                            onChange={e => {
                              const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                              const list = laborSummary.map((item, i) => i === idx ? { ...item, count: val } : item);
                              setLaborSummary(list);
                              scheduleResourceSync({ laborSummary: list }, 'Updated daily labor deployment');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300"
                          />
                        </td>
                        <td className="p-2 text-center border-r border-slate-200 dark:border-slate-700 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {pct}%
                        </td>
                        {!isReadonly && (
                          <td className="p-1 text-center print:hidden">
                            <button
                              type="button"
                              onClick={() => {
                                const list = laborSummary.filter((_, i) => i !== idx);
                                setLaborSummary(list);
                                scheduleResourceSync({ laborSummary: list }, 'Removed labor role');
                              }}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer"
                              title="Remove role"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100">
                    <td className="p-2 border-r border-slate-200 dark:border-slate-700">Total Daily Personnel on Site</td>
                    <td className="p-2 text-center border-r border-slate-200 dark:border-slate-700 font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                      {summaryStats.totalLaborCount}
                    </td>
                    <td className="p-2 text-center border-r border-slate-200 dark:border-slate-700 font-mono tabular-nums">
                      {summaryStats.totalLaborCount > 0 ? '100%' : '0%'}
                    </td>
                    {!isReadonly && <td className="print:hidden"></td>}
                  </tr>
                </tfoot>
              </table>
            </div>
            <HorizontalScrollBar targetRef={laborScrollRef} label="labor deployment" />
          </div>

          {/* 2.2 Equipment Fleet Manager (Unique Plate Number Registry + Daily Status + Monthly Aggregate) */}
          <EquipmentFleetManager
            project={project}
            allProjects={allProjects}
            selectedDate={selectedDate}
            targetMonth={summaryTargetMonth}
            onChangeTargetMonth={setSummaryTargetMonth}
            equipmentRegistry={equipmentRegistry}
            onUpdateRegistry={handleUpdateEquipmentRegistry}
            equipmentFleet={equipmentFleet}
            onUpdateEquipmentFleet={(nextFleet, note) => {
              setEquipmentFleet(nextFleet);
              scheduleResourceSync({ equipmentFleet: nextFleet }, note);
            }}
            idleEquipmentList={idleEquipmentList}
            onUpdateIdleEquipment={(nextIdle, note) => {
              setIdleEquipmentList(nextIdle);
              scheduleResourceSync({ idleEquipmentList: nextIdle }, note);
            }}
            currentActivities={currentActivities}
            sections={sections}
            liveDailySiteLogs={liveDailySiteLogs}
            onSyncIdleFromFleet={handleSyncIdleFromFleet}
            isReadonly={isReadonly}
          />

          {/* 2.2b Idle & Non-Working Equipment Register */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Idle &amp; Non-Working Equipment Register
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className={`text-xs font-mono font-semibold tabular-nums ${
                  summaryStats.registeredIdleUnits > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}>
                  {summaryStats.registeredIdleUnits} Idle Units · {summaryStats.totalIdleHours.toFixed(1)}h Lost
                </span>
              </div>
              {!isReadonly && (
                <div className="flex items-center gap-2 print:hidden flex-wrap">
                  {(summaryStats.standbyEquipment + summaryStats.breakdownEquipment) > 0 && (
                    <button
                      type="button"
                      onClick={handleSyncIdleFromFleet}
                      className="text-xs text-slate-700 dark:text-slate-200 hover:text-slate-900 font-semibold flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                      title="Pull standby, breakdown, and maintenance rows from Fleet Deployment above"
                    >
                      <RefreshCw className="w-3 h-3 text-amber-600" /> Sync from Fleet
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const next: DailyIdleEquipmentRecord[] = [
                        ...idleEquipmentList,
                        {
                          id: `idle_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                          equipmentName: '',
                          plateOrSerialNo: '',
                          capacityOrType: '',
                          quantity: 1,
                          idleCategory: 'Mechanical Breakdown',
                          idleHours: 8,
                          stationLocation: '',
                          reasonAndAction: ''
                        }
                      ];
                      setIdleEquipmentList(next);
                      scheduleResourceSync({ idleEquipmentList: next }, 'Registered idle equipment unit');
                    }}
                    className="text-xs text-amber-800 dark:text-amber-200 hover:text-amber-950 font-semibold flex items-center gap-1 px-2.5 py-1 rounded bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Register Idle Equipment
                  </button>
                  {idleEquipmentList.length > 0 && (
                    confirmActionKey === 'clr_idle_equip' ? (
                      <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear idle log?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIdleEquipmentList([]);
                            scheduleResourceSync({ idleEquipmentList: [] }, 'Cleared idle equipment register');
                            setConfirmActionKey(null);
                          }}
                          className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('clr_idle_equip')}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium px-2 py-1 cursor-pointer"
                      >
                        Clear
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <div ref={idleEqScrollRef} className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                    <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[150px]">Machine / Equipment Name</th>
                    <th className="p-2 w-28 border-r border-slate-200 dark:border-slate-700">Plate / Serial #</th>
                    <th className="p-2 w-28 border-r border-slate-200 dark:border-slate-700">Capacity / Type</th>
                    <th className="p-2 w-14 text-center border-r border-slate-200 dark:border-slate-700">Qty</th>
                    <th className="p-2 w-48 border-r border-slate-200 dark:border-slate-700">Idle Reason Category</th>
                    <th className="p-2 w-20 text-center border-r border-slate-200 dark:border-slate-700">Idle Hrs</th>
                    <th className="p-2 w-32 border-r border-slate-200 dark:border-slate-700">Station / Yard</th>
                    <th className="p-2 min-w-[180px] border-r border-slate-200 dark:border-slate-700">Root Cause &amp; Recovery Plan</th>
                    {!isReadonly && <th className="p-2 w-10 text-center print:hidden"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {idleEquipmentList.length > 0 ? idleEquipmentList.map((eq, idx) => (
                    <tr key={eq.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-slate-800 dark:text-slate-100">
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 font-medium">
                        <input
                          value={eq.equipmentName}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, equipmentName: e.target.value } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle machine name');
                          }}
                          placeholder="e.g. Dump Truck Sino 20T"
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-medium"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <input
                          value={eq.plateOrSerialNo || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, plateOrSerialNo: e.target.value } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle machine plate/ID');
                          }}
                          placeholder="ET-3-44210"
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono text-[11px] text-slate-600 dark:text-slate-300"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <input
                          value={eq.capacityOrType || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, capacityOrType: e.target.value } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle machine capacity');
                          }}
                          placeholder="16 m³ / 140HP"
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          type="number"
                          min={1}
                          max={99}
                          disabled={isReadonly}
                          value={eq.quantity ?? 1}
                          onChange={e => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, quantity: val } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle equipment quantity');
                          }}
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono font-bold tabular-nums text-amber-700 dark:text-amber-300"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <select
                          disabled={isReadonly}
                          value={eq.idleCategory}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, idleCategory: e.target.value as DailyIdleEquipmentRecord['idleCategory'] } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle equipment reason category');
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-100 outline-none"
                        >
                          {IDLE_EQUIPMENT_CATEGORIES.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          type="number"
                          min={0}
                          max={24}
                          step={0.5}
                          disabled={isReadonly}
                          value={eq.idleHours ?? 0}
                          onChange={e => {
                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, idleHours: val } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle equipment hours');
                          }}
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono font-bold tabular-nums text-rose-700 dark:text-rose-400"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <input
                          value={eq.stationLocation || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, stationLocation: e.target.value } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle machine location');
                          }}
                          placeholder="Camp Workshop / Km"
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <input
                          value={eq.reasonAndAction || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = idleEquipmentList.map((item, i) => i === idx ? { ...item, reasonAndAction: e.target.value } : item);
                            setIdleEquipmentList(next);
                            scheduleResourceSync({ idleEquipmentList: next }, 'Updated idle equipment cause & recovery plan');
                          }}
                          placeholder="Hydraulic hose burst; spares dispatched..."
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                        />
                      </td>
                      {!isReadonly && (
                        <td className="p-1 text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const next = idleEquipmentList.filter((_, i) => i !== idx);
                              setIdleEquipmentList(next);
                              scheduleResourceSync({ idleEquipmentList: next }, 'Removed idle equipment entry');
                            }}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer"
                            title="Remove idle equipment entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={isReadonly ? 8 : 9} className="p-3 text-center text-slate-400 dark:text-slate-500 italic">
                        No idle or broken-down equipment registered for {selectedDate}. Click &quot;+ Register Idle Equipment&quot; above to document standby/down machinery.
                      </td>
                    </tr>
                  )}
                </tbody>
                {idleEquipmentList.length > 0 && (
                  <tfoot>
                    <tr className="bg-amber-50/60 dark:bg-amber-950/20 font-bold text-slate-800 dark:text-slate-200 border-t border-slate-200 dark:border-slate-700">
                      <td colSpan={3} className="p-2 text-right">Total Registered Idle Equipment:</td>
                      <td className="p-2 text-center font-mono tabular-nums text-amber-700 dark:text-amber-300">
                        {summaryStats.registeredIdleUnits}
                      </td>
                      <td className="p-2 text-right text-slate-500 dark:text-slate-400">Total Machine-Hours Lost:</td>
                      <td className="p-2 text-center font-mono tabular-nums text-rose-700 dark:text-rose-300">
                        {summaryStats.totalIdleHours.toFixed(1)}h
                      </td>
                      <td colSpan={isReadonly ? 2 : 3} className="p-2 text-slate-500 dark:text-slate-400 text-[11px]">
                        Included in Daily Progress Report (DPR) &amp; Monthly Audit
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <HorizontalScrollBar targetRef={idleEqScrollRef} label="idle equipment" />
          </div>

          {/* 2.3 Site Materials Tracker */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Package className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Site Materials Tracker (Receipts &amp; Usage)
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className="text-xs font-mono font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                  {materialsList.length} Items · Received: {summaryStats.totalMaterialReceived.toLocaleString()} · Used: {summaryStats.totalMaterialUsed.toLocaleString()}
                </span>
              </div>
              {!isReadonly && (
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      const next: DailyMaterialItem[] = [
                        ...materialsList,
                        {
                          id: 'mat_' + Date.now(),
                          material: 'Cement / Bitumen / Fuel',
                          unit: 'Tons',
                          received: 0,
                          used: 0,
                          balance: 0,
                          remarks: ''
                        }
                      ];
                      setMaterialsList(next);
                      scheduleResourceSync({ materialsList: next }, 'Added daily material item');
                    }}
                    className="text-xs text-teal-700 dark:text-teal-300 hover:text-teal-900 font-semibold flex items-center gap-1 px-2.5 py-1 rounded bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Material
                  </button>
                  {materialsList.length > 0 && (
                    confirmActionKey === 'clr_materials' ? (
                      <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear materials?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setMaterialsList([]);
                            scheduleResourceSync({ materialsList: [] }, 'Cleared daily materials tracker');
                            setConfirmActionKey(null);
                          }}
                          className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('clr_materials')}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium px-2 py-1 cursor-pointer"
                      >
                        Clear
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <div ref={materialsScrollRef} className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                    <th className="p-2 border-r border-slate-200 dark:border-slate-700">Material Description</th>
                    <th className="p-2 w-24 text-center border-r border-slate-200 dark:border-slate-700">Unit</th>
                    <th className="p-2 w-28 text-center border-r border-slate-200 dark:border-slate-700">Received Today</th>
                    <th className="p-2 w-28 text-center border-r border-slate-200 dark:border-slate-700">Used Today</th>
                    <th className="p-2 w-28 text-center border-r border-slate-200 dark:border-slate-700">Closing Balance</th>
                    <th className="p-2 border-r border-slate-200 dark:border-slate-700">Remarks</th>
                    {!isReadonly && <th className="p-2 w-10 text-center print:hidden"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {materialsList.length > 0 ? materialsList.map((mat, idx) => (
                    <tr key={mat.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-slate-800 dark:text-slate-100">
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 font-medium">
                        <input
                          value={mat.material}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = materialsList.map((item, i) => i === idx ? { ...item, material: e.target.value } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material name');
                          }}
                          placeholder="e.g. OPC Cement / Diesel"
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-medium"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          value={mat.unit || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = materialsList.map((item, i) => i === idx ? { ...item, unit: e.target.value } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material unit');
                          }}
                          placeholder="Tons/L"
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-semibold"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          disabled={isReadonly}
                          value={mat.received}
                          onChange={e => {
                            const received = Math.max(0, parseFloat(e.target.value) || 0);
                            const next = materialsList.map((item, i) => i === idx ? { ...item, received } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material received quantity');
                          }}
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          disabled={isReadonly}
                          value={mat.used}
                          onChange={e => {
                            const used = Math.max(0, parseFloat(e.target.value) || 0);
                            const next = materialsList.map((item, i) => i === idx ? { ...item, used } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material used quantity');
                          }}
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                        <input
                          type="number"
                          step="any"
                          disabled={isReadonly}
                          value={mat.balance ?? Math.max(0, (Number(mat.received) || 0) - (Number(mat.used) || 0))}
                          onChange={e => {
                            const balance = parseFloat(e.target.value) || 0;
                            const next = materialsList.map((item, i) => i === idx ? { ...item, balance } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material balance');
                          }}
                          className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200"
                        />
                      </td>
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                        <input
                          value={mat.remarks || ''}
                          disabled={isReadonly}
                          onChange={e => {
                            const next = materialsList.map((item, i) => i === idx ? { ...item, remarks: e.target.value } : item);
                            setMaterialsList(next);
                            scheduleResourceSync({ materialsList: next }, 'Updated material remarks');
                          }}
                          placeholder="Delivery note / stockpile..."
                          className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                        />
                      </td>
                      {!isReadonly && (
                        <td className="p-1 text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const next = materialsList.filter((_, i) => i !== idx);
                              setMaterialsList(next);
                              scheduleResourceSync({ materialsList: next }, 'Removed material row');
                            }}
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer"
                            title="Remove material"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan={isReadonly ? 6 : 7} className="p-3 text-center text-slate-400 dark:text-slate-500 italic">
                        No materials logged for {selectedDate}. Click &quot;+ Add Material&quot; above to track deliveries and usage.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <HorizontalScrollBar targetRef={materialsScrollRef} label="site materials" />
          </div>

          {/* 2.4 Site & Industrial Production Table (Linked with Logistics & Resources) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Factory className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Site &amp; Industrial Production
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <Link2 className="w-3 h-3" />
                  Synced to Logistics ({logisticsProductionContext.targetRecord?.monthName || logisticsProductionContext.monthKey})
                </span>
              </div>
              {!isReadonly && (
                <div className="flex items-center gap-2 flex-wrap print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      const synced = reconcileProductionListWithLogistics(productionList, project, selectedDate, { appendMissingLogisticsProduction: true });
                      setProductionList(synced);
                      scheduleResourceSync({ productionList: synced }, 'Synced Site & Industrial Production Table from Logistics & Resources');
                      showNotice(
                        'success',
                        `Site & Industrial Production synced with Logistics (${logisticsProductionContext.productionItems.length} production plants).`,
                        3500
                      );
                    }}
                    className="text-xs text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 font-semibold flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 transition cursor-pointer"
                    title="Pull and synchronize production items, targets, and cumulative totals from Logistics & Resources"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Sync from Logistics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...productionList, { id: 'p_' + Date.now(), facilityName: 'New Processing Unit', itemProduced: 'Aggregate / Concrete', unit: 'm³', targetOutput: 200, actualOutput: 0, previousCumulative: 0, operatingHours: 8.0, remarks: 'Active' }];
                      setProductionList(next);
                      scheduleResourceSync({ productionList: next }, 'Added plant production unit');
                    }}
                    className="text-xs text-purple-700 dark:text-purple-300 hover:text-purple-900 font-medium flex items-center gap-1 px-2.5 py-1 rounded bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Plant Row
                  </button>
                  {productionList.length > 0 && (
                    confirmActionKey === 'clr_production' ? (
                      <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear table?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setProductionList([]);
                            scheduleResourceSync({ productionList: [] }, 'Cleared plant production table');
                            setConfirmActionKey(null);
                          }}
                          className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('clr_production')}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium px-2 py-1 cursor-pointer"
                        title="Delete all production rows"
                      >
                        Clear Table
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <div ref={productionScrollRef} className="overflow-x-auto">
              <table
                className="min-w-full table-fixed text-xs text-left border-collapse"
                style={{ width: `${totalProdTableWidth}px` }}
              >
                <colgroup>
                  {PRODUCTION_COL_META.map(col => (
                    <col key={col.key} style={{ width: `${prodColWidths[col.key]}px` }} />
                  ))}
                  {!isReadonly && <col style={{ width: '48px' }} />}
                </colgroup>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">
                    {[
                      { key: 'facilityName' as ProductionColKey, label: 'Facility / Plant Name', align: 'text-left' },
                      { key: 'itemProduced' as ProductionColKey, label: 'Material / Item', align: 'text-left' },
                      { key: 'unit' as ProductionColKey, label: 'Unit', align: 'text-center' },
                      { key: 'targetOutput' as ProductionColKey, label: 'Target', align: 'text-center' },
                      { key: 'actualOutput' as ProductionColKey, label: 'Actual Today', align: 'text-center text-blue-700 dark:text-blue-400' },
                      { key: 'previousCumulative' as ProductionColKey, label: 'Previous Total', align: 'text-center text-slate-500 dark:text-slate-400' },
                      { key: 'cumulativeToDate' as ProductionColKey, label: 'Cumulative To Date', align: 'text-center text-rose-600 dark:text-rose-400 font-bold' },
                      { key: 'logisticsLink' as ProductionColKey, label: 'Logistics & Resources Link', align: 'text-left text-emerald-700 dark:text-emerald-400' },
                      { key: 'operatingHours' as ProductionColKey, label: 'Hours', align: 'text-center' },
                      { key: 'remarks' as ProductionColKey, label: 'Remarks', align: 'text-left' }
                    ].map(col => (
                      <th
                        key={col.key}
                        className={`p-2.5 border-r border-slate-200 dark:border-slate-700 relative group/col select-none ${col.align}`}
                      >
                        <span className="block truncate pr-1.5" title={col.label}>
                          {col.label}
                        </span>
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          title="Drag to resize column (double-click to reset)"
                          onMouseDown={e => startProdColResize(col.key, e)}
                          onDoubleClick={() => updateProdColWidth(col.key, DEFAULT_PRODUCTION_COL_WIDTHS[col.key])}
                          className={`print:hidden absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize z-10 flex items-center justify-center transition-colors ${
                            resizingProdCol === col.key
                              ? 'bg-indigo-500/30'
                              : 'hover:bg-indigo-400/20'
                          }`}
                        >
                          <span
                            className={`w-[2px] h-4 rounded-full transition-colors ${
                              resizingProdCol === col.key
                                ? 'bg-indigo-600 dark:bg-indigo-400 h-full'
                                : 'bg-transparent group-hover/col:bg-indigo-400/80'
                            }`}
                          />
                        </div>
                      </th>
                    ))}
                    {!isReadonly && <th className="p-2.5 text-center print:hidden">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {productionList.length > 0 ? productionList.map((prod, idx) => {
                    const cumTotal = (prod.previousCumulative || 0) + (prod.actualOutput || 0);
                    const linkedLogisticsItem = prod.linkedLogisticsId
                      ? logisticsProductionContext.allItems.find(m => m.id === prod.linkedLogisticsId)
                      : undefined;
                    return (
                      <tr key={prod.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-slate-800 dark:text-slate-100">
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 font-medium">
                          <input
                            value={prod.facilityName}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, facilityName: e.target.value } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant production unit');
                            }}
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-medium"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={prod.itemProduced}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, itemProduced: e.target.value } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant item produced');
                            }}
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                          <select
                            value={prod.unit}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, unit: e.target.value } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant unit');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none font-bold text-xs cursor-pointer dark:bg-slate-900"
                          >
                            {!MEASUREMENT_UNITS.includes(prod.unit) && prod.unit && (
                              <option value={prod.unit}>{prod.unit}</option>
                            )}
                            {MEASUREMENT_UNITS.map(u => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                          <input
                            type="number"
                            value={prod.targetOutput}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, targetOutput: parseFloat(e.target.value) || 0 } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant target output');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center text-blue-700 dark:text-blue-400 font-bold">
                          <input
                            type="number"
                            value={prod.actualOutput}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, actualOutput: parseFloat(e.target.value) || 0 } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant actual output');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-bold text-blue-700 dark:text-blue-400 tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                          <input
                            type="number"
                            value={prod.previousCumulative || 0}
                            disabled={isReadonly || Boolean(linkedLogisticsItem)}
                            title={linkedLogisticsItem ? 'Auto-synced with Logistics & Resources Total To Date' : 'Previous cumulative output'}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, previousCumulative: parseFloat(e.target.value) || 0 } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant previous cumulative');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-500 dark:text-slate-400 font-medium tabular-nums disabled:opacity-80"
                          />
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {cumTotal.toLocaleString()} {prod.unit}
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-[10px]">
                          <div className="space-y-1">
                            <select
                              value={linkedLogisticsItem?.id || ''}
                              disabled={isReadonly}
                              onChange={e => {
                                const selectedId = e.target.value;
                                if (!selectedId) {
                                  const list = productionList.map((item, i) =>
                                    i === idx ? { ...item, linkedLogisticsId: '__unlinked__', linkedLogisticsCategory: undefined } : item
                                  );
                                  setProductionList(list);
                                  scheduleResourceSync({ productionList: list }, 'Unlinked plant row from Logistics & Resources');
                                  return;
                                }
                                const chosen = logisticsProductionContext.allItems.find(m => m.id === selectedId);
                                if (!chosen) return;
                                const curActual = Number(prod.actualOutput) || 0;
                                const list = productionList.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        linkedLogisticsId: chosen.id,
                                        linkedLogisticsCategory: chosen.category || 'Production',
                                        itemProduced: chosen.desc,
                                        unit: extractUnitFromLogisticsItem(chosen),
                                        targetOutput: item.targetOutput > 0 ? item.targetOutput : (chosen.monthlyTarget ? Math.max(1, Math.round(chosen.monthlyTarget / 26)) : 0),
                                        previousCumulative: Math.max(0, Number(((chosen.totalToDate || 0) - curActual).toFixed(2)))
                                      }
                                    : item
                                );
                                setProductionList(list);
                                scheduleResourceSync({ productionList: list }, `Linked plant row to Logistics item: ${chosen.desc}`);
                              }}
                              className={`w-full rounded px-1.5 py-0.5 text-[10px] font-semibold border outline-none cursor-pointer ${
                                linkedLogisticsItem
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <option value="">— Unlinked (Select Logistics Item) —</option>
                              {logisticsProductionContext.productionItems.length > 0 && (
                                <optgroup label="Own Material Production (Logistics)">
                                  {logisticsProductionContext.productionItems.map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.desc} ({(m.totalToDate || 0).toLocaleString()} {extractUnitFromLogisticsItem(m)})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {logisticsProductionContext.supplyItems.length > 0 && (
                                <optgroup label="Material Supply Logistics">
                                  {logisticsProductionContext.supplyItems.map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.desc} ({(m.totalToDate || 0).toLocaleString()})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            {linkedLogisticsItem ? (
                              <div className="flex items-center justify-between gap-1 text-[9px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400 px-0.5">
                                <span>Mo: {(linkedLogisticsItem.thisMonth || 0).toLocaleString()}/{(linkedLogisticsItem.monthlyTarget || 0).toLocaleString()}</span>
                                <span>Bal: {(linkedLogisticsItem.remainingBalance || 0).toLocaleString()}</span>
                              </div>
                            ) : (
                              !isReadonly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const created = createLogisticsProductionItemFromDaily(
                                      project,
                                      selectedDate,
                                      prod,
                                      currentUserObj?.email || currentUserObj?.username
                                    );
                                    if (created.newLogisticsId === '__locked__') {
                                      showNotice(
                                        'warning',
                                        "This month's Logistics & Material Production record is approved and locked by Directorate Admin. Only Master Admin can unlock it before adding new linked items.",
                                        5000
                                      );
                                      return;
                                    }
                                    const list = productionList.map((item, i) =>
                                      i === idx ? { ...item, linkedLogisticsId: created.newLogisticsId, linkedLogisticsCategory: 'Production' } : item
                                    );
                                    setProductionList(list);
                                    latestStateRef.current = { ...latestStateRef.current, productionList: list };
                                    commitDailySync(
                                      { productionList: list },
                                      undefined,
                                      `Created and linked Logistics production item for ${prod.itemProduced || prod.facilityName}`,
                                      {
                                        monthlyResourceRecords: created.monthlyResourceRecords,
                                        materialProduction: created.materialProduction
                                      }
                                    );
                                    showNotice('success', `Pushed "${prod.itemProduced || prod.facilityName}" to Logistics & Resources.`, 3500);
                                  }}
                                  className="text-[9px] font-bold text-purple-700 dark:text-purple-300 hover:underline px-0.5 cursor-pointer"
                                >
                                  + Push to Logistics &amp; Resources
                                </button>
                              )
                            )}
                          </div>
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 text-center">
                          <input
                            type="number"
                            value={prod.operatingHours ?? 8}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, operatingHours: parseFloat(e.target.value) || 0 } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant operating hours');
                            }}
                            className="w-full text-center bg-transparent px-1 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded tabular-nums"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={prod.remarks || ''}
                            disabled={isReadonly}
                            onChange={e => {
                              const list = productionList.map((item, i) => i === idx ? { ...item, remarks: e.target.value } : item);
                              setProductionList(list);
                              scheduleResourceSync({ productionList: list }, 'Updated plant remarks');
                            }}
                            placeholder="Remarks..."
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                          />
                        </td>
                        {!isReadonly && (
                          <td className="p-1.5 text-center print:hidden">
                            <button
                              type="button"
                              onClick={() => {
                                const list = productionList.filter((_, i) => i !== idx);
                                setProductionList(list);
                                scheduleResourceSync({ productionList: list }, 'Removed plant production row');
                              }}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded cursor-pointer"
                              title="Delete row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={isReadonly ? 10 : 11} className="p-3 text-center text-slate-400 dark:text-slate-500 italic">
                        No production units currently recorded. Click &quot;Sync from Logistics&quot; or &quot;+ Add Plant Row&quot; above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <HorizontalScrollBar targetRef={productionScrollRef} label="production" />
          </div>
        </div>

        {/* 3. ROAD CONSTRUCTION SAFETY, TOOLBOX TALK & INCIDENT REPORTING FORMAT */}
        <div className={(activeTab === 'all' || activeTab === 'safety') ? 'space-y-5' : 'hidden print:block space-y-5'}>
          {/* 3.1 Daily HSE Compliance & Pre-Shift Toolbox Talk */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <ShieldAlert className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Daily HSE Compliance &amp; Toolbox Talk
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className={`text-xs font-mono font-semibold tabular-nums ${
                  toolboxTalkConducted
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}>
                  {toolboxTalkConducted ? `Conducted (${toolboxAttendees} crew)` : 'Pending'}
                </span>
              </div>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
              <div className="md:col-span-3 flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                <input
                  id="toolbox-conducted-toggle"
                  type="checkbox"
                  disabled={isReadonly}
                  checked={toolboxTalkConducted}
                  onChange={e => {
                    const checked = e.target.checked;
                    setToolboxTalkConducted(checked);
                    scheduleResourceSync({ toolboxTalkConducted: checked }, 'Updated toolbox talk compliance');
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="toolbox-conducted-toggle" className="font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                  Toolbox Talk Conducted
                </label>
              </div>

              <div className="md:col-span-6">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Safety Briefing Topic
                </label>
                <input
                  type="text"
                  disabled={isReadonly}
                  value={toolboxTalkTopic}
                  onChange={e => {
                    const val = e.target.value;
                    setToolboxTalkTopic(val);
                    scheduleResourceSync({ toolboxTalkTopic: val }, 'Updated toolbox talk topic');
                  }}
                  placeholder="e.g. Traffic flagging, PPE enforcement, trench shoring & equipment blind-spot safety"
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Crew Attendees
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isReadonly}
                  value={toolboxAttendees}
                  onChange={e => {
                    const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                    setToolboxAttendees(val);
                    scheduleResourceSync({ toolboxAttendees: val }, 'Updated toolbox talk attendee count');
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>

              <div className="md:col-span-12">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Work-Zone Safety, Traffic Control, Signage &amp; PPE Inspection Note
                </label>
                <input
                  type="text"
                  disabled={isReadonly}
                  value={safetyChecklistNote}
                  onChange={e => {
                    const val = e.target.value;
                    setSafetyChecklistNote(val);
                    scheduleResourceSync({ safetyChecklistNote: val }, 'Updated work-zone HSE inspection note');
                  }}
                  placeholder="Confirm detour barricades, flagmen stations, reflective vests/helmets, fire extinguishers & first-aid kits verified..."
                  className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* 3.2 Safety Incident & Near-Miss Reporting Format */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <AlertTriangle className={`w-4 h-4 ${safetyIncidents.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`} />
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">
                  Safety Incident &amp; Near-Miss Register
                </h3>
                <span className="text-xs text-slate-300 dark:text-slate-700">·</span>
                <span className={`text-xs font-mono font-semibold tabular-nums ${
                  safetyIncidents.length > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}>
                  {safetyIncidents.length > 0
                    ? `${safetyIncidents.length} Reported`
                    : 'Zero Incidents'}
                </span>
              </div>
              {!isReadonly && (
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                      const next: DailySafetyIncidentRecord[] = [
                        ...safetyIncidents,
                        {
                          id: `saf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                          time: hhmm,
                          locationStation: '',
                          incidentType: 'Near Miss',
                          severity: 'Low',
                          personsInvolved: '',
                          description: '',
                          immediateAction: '',
                          reportedTo: 'Resident Engineer / HSE Officer',
                          status: 'Open'
                        }
                      ];
                      setSafetyIncidents(next);
                      scheduleResourceSync({ safetyIncidents: next }, 'Added daily safety incident report');
                    }}
                    className="text-xs text-rose-700 dark:text-rose-200 hover:text-rose-950 font-semibold flex items-center gap-1 px-2.5 py-1 rounded bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Report Safety Incident
                  </button>
                  {safetyIncidents.length > 0 && (
                    confirmActionKey === 'clr_safety' ? (
                      <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-2 py-0.5">
                        <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear incidents?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSafetyIncidents([]);
                            scheduleResourceSync({ safetyIncidents: [] }, 'Cleared daily safety incidents');
                            setConfirmActionKey(null);
                          }}
                          className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('clr_safety')}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium px-2 py-1 cursor-pointer"
                      >
                        Clear
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {safetyIncidents.length > 0 ? (
              <>
              <div ref={safetyScrollRef} className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                      <th className="p-2 w-20 border-r border-slate-200 dark:border-slate-700">Time</th>
                      <th className="p-2 w-28 border-r border-slate-200 dark:border-slate-700">Station / Area</th>
                      <th className="p-2 w-44 border-r border-slate-200 dark:border-slate-700">Incident Type</th>
                      <th className="p-2 w-24 border-r border-slate-200 dark:border-slate-700">Severity</th>
                      <th className="p-2 w-32 border-r border-slate-200 dark:border-slate-700">Persons / Unit</th>
                      <th className="p-2 min-w-[180px] border-r border-slate-200 dark:border-slate-700">Description of Incident</th>
                      <th className="p-2 min-w-[180px] border-r border-slate-200 dark:border-slate-700">Immediate Corrective Action</th>
                      <th className="p-2 w-32 border-r border-slate-200 dark:border-slate-700">Reported To</th>
                      <th className="p-2 w-32 border-r border-slate-200 dark:border-slate-700">Status</th>
                      {!isReadonly && <th className="p-2 w-10 text-center print:hidden"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {safetyIncidents.map((inc, idx) => (
                      <tr key={inc.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition text-slate-800 dark:text-slate-100">
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            type="time"
                            value={inc.time || ''}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, time: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident time');
                            }}
                            className="w-full bg-transparent px-1 py-0.5 outline-none font-mono text-[11px]"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={inc.locationStation}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, locationStation: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident location');
                            }}
                            placeholder="Km 205+400"
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded font-medium"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <select
                            disabled={isReadonly}
                            value={inc.incidentType}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, incidentType: e.target.value as DailySafetyIncidentRecord['incidentType'] } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident type');
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-[11px] font-medium outline-none"
                          >
                            {SAFETY_INCIDENT_TYPES.map(t => (
                              <option key={t} value={t}>{t}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <select
                            disabled={isReadonly}
                            value={inc.severity}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, severity: e.target.value as DailySafetyIncidentRecord['severity'] } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident severity');
                            }}
                            className={`w-full border rounded px-1.5 py-1 text-[11px] font-bold outline-none ${
                              inc.severity === 'Critical' || inc.severity === 'High'
                                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                                : inc.severity === 'Moderate'
                                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {SAFETY_INCIDENT_SEVERITIES.map(sev => (
                              <option key={sev} value={sev}>{sev}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={inc.personsInvolved || ''}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, personsInvolved: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated persons involved in incident');
                            }}
                            placeholder="Operator / Flagman"
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-700 dark:text-slate-200"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={inc.description}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, description: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident description');
                            }}
                            placeholder="What happened & root cause..."
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={inc.immediateAction}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, immediateAction: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident immediate action');
                            }}
                            placeholder="First aid / detour / halt..."
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <input
                            value={inc.reportedTo || ''}
                            disabled={isReadonly}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, reportedTo: e.target.value } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident recipient');
                            }}
                            placeholder="RE / HSE Officer"
                            className="w-full bg-transparent px-1.5 py-0.5 outline-none focus:bg-white dark:focus:bg-slate-900 rounded text-slate-600 dark:text-slate-300"
                          />
                        </td>
                        <td className="p-1.5 border-r border-slate-200 dark:border-slate-700">
                          <select
                            disabled={isReadonly}
                            value={inc.status}
                            onChange={e => {
                              const next = safetyIncidents.map((item, i) => i === idx ? { ...item, status: e.target.value as DailySafetyIncidentRecord['status'] } : item);
                              setSafetyIncidents(next);
                              scheduleResourceSync({ safetyIncidents: next }, 'Updated safety incident status');
                            }}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-[11px] font-semibold outline-none"
                          >
                            <option value="Open">Open</option>
                            <option value="Under Investigation">Under Investigation</option>
                            <option value="Closed / Mitigated">Closed / Mitigated</option>
                          </select>
                        </td>
                        {!isReadonly && (
                          <td className="p-1 text-center print:hidden">
                            <button
                              type="button"
                              onClick={() => {
                                const next = safetyIncidents.filter((_, i) => i !== idx);
                                setSafetyIncidents(next);
                                scheduleResourceSync({ safetyIncidents: next }, 'Removed safety incident entry');
                              }}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer"
                              title="Remove safety incident"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <HorizontalScrollBar targetRef={safetyScrollRef} label="safety incidents" />
              </>
            ) : (
              <div className="p-4 flex items-center justify-between gap-3 bg-emerald-50/40 dark:bg-emerald-950/10 text-xs">
                <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Zero Safety Incidents Reported</strong> for {formatDisplayDate(selectedDate)}. All active road construction zones maintained safe operations.
                  </span>
                </div>
                {!isReadonly && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 print:hidden">
                    Use &quot;+ Report Safety Incident&quot; above if an incident or near-miss occurs.
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4. NOTES, FIELD CHALLENGES & WORK PLAN FOR TOMORROW */}
        <div className={(activeTab === 'all' || activeTab === 'challenges') ? 'space-y-5' : 'hidden print:block space-y-5'}>
          {/* Daily Notes — Construction Manager Field Context */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white tracking-wide">
                    Daily Notes — Construction Manager Field Context
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Summarize site progress, QA inspections, crew allocation, or schedule mitigation actions. Synced automatically.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3.5 space-y-2">
              <label htmlFor="daily-manager-notes-input" className="sr-only">
                Construction Manager Daily Notes for {selectedDate}
              </label>
              <textarea
                id="daily-manager-notes-input"
                rows={3}
                disabled={isReadonly}
                value={dailyNotes}
                onChange={e => {
                  const val = e.target.value;
                  setDailyNotes(val);
                  scheduleResourceSync({ dailyNotes: val }, `Updated Daily Notes for ${selectedDate}`);
                }}
                placeholder="Summarize today's crew allocation, equipment bottlenecks, quarry/batching throughput, material deliveries, QA inspections, or schedule mitigation actions..."
                className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 resize-y disabled:opacity-70"
              />
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums print:hidden">
                {dailyNotes.length} characters · Linked to date <strong className="font-mono text-slate-700 dark:text-slate-200">{selectedDate}</strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Problems & Field Challenges */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-3 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 flex justify-between items-center gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <h3 className="text-xs font-bold text-amber-900 dark:text-amber-200 tracking-wide">Problems &amp; Field Challenges</h3>
                </div>
                {!isReadonly && (
                  <div className="flex items-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() => {
                        const updated = [...siteChallenges, 'New site issue or delay remark...'];
                        setSiteChallenges(updated);
                        scheduleResourceSync({ siteChallenges: updated }, 'Added site challenge');
                      }}
                      className="text-xs text-amber-800 dark:text-amber-300 hover:text-amber-950 font-semibold cursor-pointer"
                    >
                      + Add Issue
                    </button>
                    {siteChallenges.length > 0 && (
                      confirmActionKey === 'clr_challenges' ? (
                        <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSiteChallenges([]);
                              scheduleResourceSync({ siteChallenges: [] }, 'Cleared site challenges');
                              setConfirmActionKey(null);
                            }}
                            className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmActionKey(null)}
                            className="text-[11px] font-medium text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey('clr_challenges')}
                          className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 cursor-pointer"
                        >
                          Clear
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
              <div className="p-3 space-y-2">
                {siteChallenges.length > 0 ? siteChallenges.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400 w-4 tabular-nums">{idx + 1}.</span>
                    <input
                      value={item}
                      disabled={isReadonly}
                      onChange={e => {
                        const updated = siteChallenges.map((c, i) => i === idx ? e.target.value : c);
                        setSiteChallenges(updated);
                        scheduleResourceSync({ siteChallenges: updated }, 'Updated site challenge');
                      }}
                      className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 outline-none focus:border-amber-500 disabled:opacity-70"
                    />
                    {!isReadonly && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = siteChallenges.filter((_, i) => i !== idx);
                          setSiteChallenges(updated);
                          scheduleResourceSync({ siteChallenges: updated }, 'Removed site challenge');
                        }}
                        className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded print:hidden cursor-pointer"
                        title="Delete challenge"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500 italic text-center py-2">
                    No field issues recorded. Site operating normally.
                  </p>
                )}
              </div>
            </div>

            {/* Work Plan for Tomorrow */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 tracking-wide">Work Plan for Tomorrow</h3>
                </div>
                {!isReadonly && (
                  <div className="flex items-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() => {
                        const list = [...tomorrowPlans, { id: 'pl_' + Date.now(), area: 'Km 210+000', description: 'Next scheduled activity', unit: 'm³', target: 200, remarks: 'Normal' }];
                        setTomorrowPlans(list);
                        scheduleResourceSync({ tomorrowPlans: list }, 'Added tomorrow work plan');
                      }}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 font-semibold cursor-pointer"
                    >
                      + Add Plan
                    </button>
                    {tomorrowPlans.length > 0 && (
                      confirmActionKey === 'clr_plans' ? (
                        <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Clear?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setTomorrowPlans([]);
                              scheduleResourceSync({ tomorrowPlans: [] }, 'Cleared tomorrow work plan');
                              setConfirmActionKey(null);
                            }}
                            className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmActionKey(null)}
                            className="text-[11px] font-medium text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey('clr_plans')}
                          className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 cursor-pointer"
                        >
                          Clear
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
              <div className="p-3 space-y-2">
                {tomorrowPlans.length > 0 ? tomorrowPlans.map((pl, idx) => (
                  <div key={pl.id || idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                    <input
                      value={pl.area}
                      disabled={isReadonly}
                      onChange={e => {
                        const list = tomorrowPlans.map((item, i) => i === idx ? { ...item, area: e.target.value } : item);
                        setTomorrowPlans(list);
                        scheduleResourceSync({ tomorrowPlans: list }, 'Updated tomorrow plan location');
                      }}
                      placeholder="Location..."
                      className="col-span-4 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 outline-none text-slate-800 dark:text-slate-100 font-mono text-[11px] disabled:opacity-70"
                    />
                    <input
                      value={pl.description}
                      disabled={isReadonly}
                      onChange={e => {
                        const list = tomorrowPlans.map((item, i) => i === idx ? { ...item, description: e.target.value } : item);
                        setTomorrowPlans(list);
                        scheduleResourceSync({ tomorrowPlans: list }, 'Updated tomorrow plan description');
                      }}
                      placeholder="Planned work..."
                      className="col-span-5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 outline-none text-slate-800 dark:text-slate-100 disabled:opacity-70"
                    />
                    <input
                      type="number"
                      disabled={isReadonly}
                      value={pl.target}
                      onChange={e => {
                        const list = tomorrowPlans.map((item, i) => i === idx ? { ...item, target: parseFloat(e.target.value) || 0 } : item);
                        setTomorrowPlans(list);
                        scheduleResourceSync({ tomorrowPlans: list }, 'Updated tomorrow plan target');
                      }}
                      className="col-span-2 text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1 py-1 outline-none font-bold text-blue-700 dark:text-blue-400 tabular-nums disabled:opacity-70"
                    />
                    {!isReadonly && (
                      <button
                        type="button"
                        onClick={() => {
                          const list = tomorrowPlans.filter((_, i) => i !== idx);
                          setTomorrowPlans(list);
                          scheduleResourceSync({ tomorrowPlans: list }, 'Removed tomorrow plan item');
                        }}
                        className="col-span-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded print:hidden cursor-pointer"
                        title="Delete plan item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500 italic text-center py-2">
                    No work plans scheduled for tomorrow. Click &quot;+ Add Plan&quot; above.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 4. SUMMARY & CALENDAR (EXECUTIVE DASHBOARD, ACTIVITY CALENDAR & MONTHLY KM ROLLUP) */}
        {activeTab === 'summary' && (
          <div className="space-y-4 print:hidden">
            <DailyActivitiesSummaryDashboard
              project={project}
              activities={activities}
              selectedDate={selectedDate}
              sections={sections}
              getDefaultUnit={getDefaultUnit}
              currentUserObj={currentUserObj}
              liveDailySiteLogs={liveDailySiteLogs}
              targetMonth={summaryTargetMonth}
              onChangeTargetMonth={setSummaryTargetMonth}
            />
            <DailyActivitiesCalendar
              project={project}
              selectedDate={selectedDate}
              onSelectDate={(dateStr) => {
                handleSelectDate(dateStr);
                setActiveTab('register');
              }}
              onJumpToResourceForm={(dateStr) => {
                handleSelectDate(dateStr);
                setActiveTab('resources');
              }}
              isReadonly={isReadonly}
            />
            <MonthlyKmAccomplishmentSummary
              embedded
              project={project}
              activities={activities}
              selectedDate={selectedDate}
              targetMonth={summaryTargetMonth}
              onChangeTargetMonth={setSummaryTargetMonth}
              onSelectDate={(dateStr) => {
                handleSelectDate(dateStr);
                setActiveTab('register');
              }}
              onFocusDailyKmInput={() => {
                setActiveTab('register');
                setTimeout(() => {
                  dailyKmInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  dailyKmInputRef.current?.focus();
                }, 150);
              }}
              sections={sections}
              currentUserObj={currentUserObj}
              liveDailySiteLogs={liveDailySiteLogs}
            />
          </div>
        )}

        {/* 5. SIGNATURES & ENDORSEMENT */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs">
          <div className="space-y-1.5">
            <span className="text-slate-500 dark:text-slate-400 font-medium uppercase text-[11px] block">Prepared By:</span>
            <div className="font-bold text-slate-900 dark:text-white">Site Engineer / Contractor Representative</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {project.contractor || 'Contractor'} · Verified on site
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-slate-500 dark:text-slate-400 font-medium uppercase text-[11px] block">Checked &amp; Endorsed By:</span>
            <div className="font-bold text-slate-900 dark:text-white">{consultantRoleLabel}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {project.consultant || 'Supervision Consultant'} · Approved
            </div>
          </div>
        </div>

      </div>

      {/* MODAL 1: PRINT SPECIFIC DAY DIALOG */}
      {isPrintSpecificDayOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden animate-in fade-in"
          onClick={() => setIsPrintSpecificDayOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="print-day-modal-title"
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-700"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 id="print-day-modal-title" className="text-sm font-bold">Print Daily Activities for Specific Day</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPrintSpecificDayOpen(false)}
                aria-label="Close print dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-800 dark:text-slate-100">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">Select Target Date to Print:</label>
                <input
                  type="date"
                  value={printTargetDate}
                  onChange={e => setPrintTargetDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 font-bold text-slate-900 dark:text-slate-100 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* Quick shortcut buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-500 dark:text-slate-400 text-[11px]">Quick Jump:</span>
                <button
                  type="button"
                  onClick={() => setPrintTargetDate(toLocalDateStr())}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 1);
                    setPrintTargetDate(toLocalDateStr(d));
                  }}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                >
                  Yesterday
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 7);
                    setPrintTargetDate(toLocalDateStr(d));
                  }}
                  className="bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                >
                  7 Days Ago
                </button>
              </div>

              {/* Target Date Snapshot */}
              {(() => {
                const targetActCount = activities.filter(a => a.date === printTargetDate).length;
                const targetHydrated = printTargetDate === selectedDate
                  ? { safetyIncidents, idleEquipmentList }
                  : hydrateDayFieldsFromProject(project, printTargetDate);
                const targetIdleUnits = (targetHydrated.idleEquipmentList || []).reduce(
                  (sum, eq) => sum + Math.max(1, Number(eq.quantity) || 1),
                  0
                );
                const targetSafetyCount = (targetHydrated.safetyIncidents || []).length;

                return (
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2 text-[11px]">
                    <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center justify-between flex-wrap gap-1">
                      <span>Report Snapshot for {formatDisplayDate(printTargetDate)}:</span>
                      <span className="text-blue-600 dark:text-blue-400 font-mono tabular-nums">
                        {targetActCount} Activities · {targetIdleUnits} Idle Units · {targetSafetyCount} Incidents
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400">
                      Generates the official ERA Daily Progress Report for {printTargetDate} including road construction quantities, HSE &amp; safety incident register, deployed &amp; idle equipment, crew/materials/plant logs, and signature blocks.
                    </p>
                  </div>
                );
              })()}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setIsPrintSpecificDayOpen(false)}
                className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDownloadDprPdf(printTargetDate);
                  setIsPrintSpecificDayOpen(false);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>Download DPR PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExecutePrintForDate(printTargetDate)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-md transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Screen View</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / MANAGE ACTIVITIES (ADD FROM STANDARD OR CUSTOM) */}
      {isAddSectionOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden animate-in fade-in"
          onClick={() => setIsAddSectionOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-sections-modal-title"
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-700"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white flex justify-between items-center">
              <div>
                <h3 id="manage-sections-modal-title" className="text-sm font-bold flex items-center gap-2">
                  <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Add &amp; Manage Activity Sections
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Add from standard ERA activities or create a custom section</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddSectionOpen(false)}
                aria-label="Close manage sections dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs max-h-[70vh] overflow-y-auto text-slate-800 dark:text-slate-100">
              {/* Section 1: Reorder Active Sections */}
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] block mb-2">
                  1. Reorder Active Sections (Move Up / Down)
                </span>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {sections.map((s, idx) => (
                    <div key={`reorder-sec-${s.id}-${idx}`} className="flex items-center justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-[11px] truncate max-w-[280px]">
                        {s.id}. {s.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveSectionUp(idx)}
                          disabled={idx === 0}
                          className="p-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          title="Move Up"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSectionDown(idx)}
                          disabled={idx === sections.length - 1}
                          className="p-1 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          title="Move Down"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 2: Standard ERA Activities Catalog */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                  <span className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] flex items-center gap-1">
                    <span>2. Standard ERA Activities</span>
                    {removedStandardSections.length > 0 && (
                      <span className="text-blue-600 dark:text-blue-400 font-semibold lowercase text-[10px]">({removedStandardSections.length} available to add)</span>
                    )}
                  </span>
                  {sections.length < WORK_SECTIONS.length && (
                    confirmActionKey === 'restore_sections' ? (
                      <div className="flex items-center gap-1 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded px-2 py-0.5">
                        <span className="text-[10px] font-semibold text-blue-800 dark:text-blue-200">Restore defaults?</span>
                        <button
                          type="button"
                          onClick={() => {
                            handleRestoreAllStandardSections();
                            setConfirmActionKey(null);
                          }}
                          className="text-[10px] font-bold text-white bg-blue-600 hover:bg-blue-700 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmActionKey(null)}
                          className="text-[10px] text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmActionKey('restore_sections')}
                        className="text-[10px] text-blue-600 dark:text-blue-400 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore All ({WORK_SECTIONS.length})
                      </button>
                    )
                  )}
                </div>

                {removedStandardSections.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {removedStandardSections.map((s, sIdx) => (
                      <div key={`removed-sec-${s.id}-${sIdx}`} className="flex items-center justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 transition">
                        <span className="font-medium text-slate-800 dark:text-slate-100 truncate text-[11px]">{s.id}. {s.name}</span>
                        <button
                          type="button"
                          onClick={() => handleAddBackStandardSection(s)}
                          className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold shrink-0 ml-2 shadow-xs transition cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5 text-emerald-800 dark:text-emerald-200 text-[11px] flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>All {WORK_SECTIONS.length} standard ERA activities are currently active in your register.</span>
                  </div>
                )}
              </div>

              {/* Section 3: Create Custom Activity Section */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <span className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] block mb-2">
                  3. Create Custom Activity Section
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-1">
                    <label className="block text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold mb-0.5">Code / No:</label>
                    <input
                      value={newSectionCode}
                      onChange={e => setNewSectionCode(e.target.value)}
                      placeholder={`e.g. ${sections.length + 1}`}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold mb-0.5">Activity Title:</label>
                    <input
                      value={newSectionName}
                      onChange={e => setNewSectionName(e.target.value)}
                      placeholder="e.g. Gabion & Retaining Wall"
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddCustomSection}
                    disabled={!newSectionName.trim()}
                    className="px-4 py-1.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs shadow-xs transition cursor-pointer"
                  >
                    + Create Custom Section
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-end">
              <button
                type="button"
                onClick={() => setIsAddSectionOpen(false)}
                className="px-4 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 rounded-lg font-medium text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: ROW EQUIPMENT RESOURCE MANAGER (Strictly Linked to Equipment Registry) */}
      {isResourceModalOpen && editingActivity && (() => {
        const activeRegList = getActiveEquipmentForDate(equipmentRegistry, selectedDate);
        const assignedList = editingActivity.equipmentList || [];
        const assignedPlateSet = new Set(
          assignedList.map(e => normalizePlateNumber(e.plateNumber)).filter(Boolean)
        );
        // Same-day lock: equipment assigned to an uncompleted activity on `selectedDate` cannot be
        // assigned to any other activity on `selectedDate`, but is free once completed or on another date.
        const lockedPlatesOnDate = getActivePlateLocksForDate(
          selectedDate,
          currentActivities,
          equipmentFleet,
          editingActivity.id
        );
        const releasedCompletedPlates = getCompletedPlatesForDate(
          selectedDate,
          currentActivities,
          editingActivity.id
        );
        const lockedCount = activeRegList.filter(r =>
          lockedPlatesOnDate.has(normalizePlateNumber(r.plateNumber))
        ).length;

        const subOptions = STRUCTURE_SUB_ACTIVITY_OPTIONS[editingActivity.activityType] || [];
        const actLocation =
          editingActivity.pipeLocation ||
          editingActivity.boxCulvertLocation ||
          editingActivity.slabCulvertLocation ||
          editingActivity.bridgeLocation ||
          (editingActivity.startStationKm &&
          editingActivity.endStationKm &&
          editingActivity.startStationKm !== editingActivity.endStationKm
            ? `${editingActivity.startStationKm} - ${editingActivity.endStationKm}`
            : editingActivity.startStationKm || editingActivity.endStationKm || '');

        const handleAddSelectedPlate = () => {
          const norm = normalizePlateNumber(modalEquipPlate);
          if (!norm || assignedPlateSet.has(norm)) return;
          if (lockedPlatesOnDate.has(norm)) return;
          const regItem = activeRegList.find(r => normalizePlateNumber(r.plateNumber) === norm);
          if (!regItem) return;
          const nextList = [
            ...assignedList,
            {
              id: `eq_${norm}_${Date.now()}`,
              plateNumber: norm,
              name: regItem.name,
              count: 1,
              status: 'Operating' as SiteEquipmentStatus,
              subActivity: modalEquipSubActivity.trim() || undefined
            }
          ];
          setEditingActivity({ ...editingActivity, equipmentList: nextList });
          setModalEquipPlate('');
        };

        const handleSaveRowEquipment = () => {
          // Defensive filter: prevent saving any plate locked to another uncompleted activity on selectedDate
          const safeAssignedList = assignedList.filter(eq => {
            const normPlate = normalizePlateNumber(eq.plateNumber);
            return !normPlate || !lockedPlatesOnDate.has(normPlate);
          });
          const keptPlateSet = new Set(
            safeAssignedList.map(eq => normalizePlateNumber(eq.plateNumber)).filter(Boolean)
          );

          const updatedAct: DailyActivityRecord = {
            ...editingActivity,
            equipmentList: safeAssignedList,
            updatedAt: new Date().toISOString()
          };
          const updatedList = [...latestStateRef.current.activities];
          const idx = updatedList.findIndex(a => a.id === updatedAct.id);
          if (idx > -1) {
            updatedList[idx] = updatedAct;
          }
          triggerDebouncedSave(updatedList, `Updated assigned equipment for Sec ${updatedAct.activityType}`);

          // Sync assigned registered plates into daily Equipment Fleet Deployment for selectedDate
          const nextFleet = [...equipmentFleet];
          let fleetChanged = false;

          // Clear activity link if a plate was removed from this activity row (preserve its daily status log)
          for (let i = 0; i < nextFleet.length; i++) {
            const flt = nextFleet[i];
            const fltPlate = normalizePlateNumber(flt.plateNumber);
            if (flt.activityId === updatedAct.id && fltPlate && !keptPlateSet.has(fltPlate)) {
              nextFleet[i] = {
                ...flt,
                activityId: undefined,
                activitySectionId: undefined,
                activityName: undefined
              };
              fleetChanged = true;
            }
          }

          safeAssignedList.forEach(eq => {
            const normPlate = normalizePlateNumber(eq.plateNumber);
            if (!normPlate) return;
            const regMeta = activeRegList.find(r => normalizePlateNumber(r.plateNumber) === normPlate);
            const eqStatus: SiteEquipmentStatus = eq.status || 'Operating';
            const counts = statusToCounts(eqStatus);
            const subAct = (eq.subActivity ?? modalEquipSubActivity).trim();
            const existingIdx = nextFleet.findIndex(f => normalizePlateNumber(f.plateNumber) === normPlate);

            if (existingIdx > -1) {
              const existing = nextFleet[existingIdx];
              nextFleet[existingIdx] = {
                ...existing,
                plateNumber: normPlate,
                name: regMeta?.name || eq.name || existing.name,
                typeCapacity: regMeta?.typeCapacity || existing.typeCapacity,
                activityId: updatedAct.id,
                activitySectionId: updatedAct.activityType,
                activityName: updatedAct.activityName || `Sec ${updatedAct.activityType}`,
                subActivity: subAct || existing.subActivity || undefined,
                locationStation: actLocation || existing.locationStation || undefined,
                dailyStatus: eqStatus,
                ...counts,
                workingHours: eqStatus === 'Operating' ? (existing.workingHours > 0 ? existing.workingHours : 8) : 0
              };
            } else {
              nextFleet.push({
                id: `flt_${normPlate}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                plateNumber: normPlate,
                name: regMeta?.name || eq.name || 'Equipment',
                typeCapacity: regMeta?.typeCapacity || '',
                deployedResources: regMeta?.defaultResources || '',
                activityId: updatedAct.id,
                activitySectionId: updatedAct.activityType,
                activityName: updatedAct.activityName || `Sec ${updatedAct.activityType}`,
                subActivity: subAct || undefined,
                locationStation: actLocation || undefined,
                dailyStatus: eqStatus,
                ...counts,
                workingHours: eqStatus === 'Operating' ? 8 : 0,
                remarks: ''
              });
            }
            fleetChanged = true;
          });

          if (fleetChanged) {
            setEquipmentFleet(nextFleet);
            scheduleResourceSync({ equipmentFleet: nextFleet }, `Synced assigned equipment to daily fleet (${selectedDate})`);
          }

          setIsResourceModalOpen(false);
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden"
            onClick={() => setIsResourceModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="assign-equipment-modal-title"
              className="bg-white dark:bg-slate-900 rounded-xl max-w-2xl w-full shadow-xl overflow-hidden border border-slate-200 dark:border-slate-700"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white flex justify-between items-center">
                <div>
                  <h3 id="assign-equipment-modal-title" className="text-sm font-bold flex items-center gap-2">
                    <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Assign Registered Equipment to Activity
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Sec {editingActivity.activityType} · {editingActivity.activityName || 'Activity'}
                    {actLocation ? ` · ${actLocation}` : ''} · {selectedDate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResourceModalOpen(false)}
                  aria-label="Close equipment assignment dialog"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4 max-h-[65vh] overflow-y-auto text-xs text-slate-800 dark:text-slate-100">
                {/* Default Sub-Activity / Stage + Registered Plate Selector */}
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Sub-Activity / Stage
                    </label>
                    {subOptions.length > 0 ? (
                      <select
                        value={subOptions.includes(modalEquipSubActivity) ? modalEquipSubActivity : '__custom__'}
                        onChange={e => {
                          if (e.target.value !== '__custom__') {
                            setModalEquipSubActivity(e.target.value);
                          }
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30"
                      >
                        <option value="__custom__">— Select stage —</option>
                        {subOptions.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={modalEquipSubActivity}
                        onChange={e => setModalEquipSubActivity(e.target.value)}
                        placeholder="e.g. Sub-base spreading, haulage, compaction..."
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Select Equipment (Registered Plate Numbers Only)
                    </label>
                    {activeRegList.length === 0 ? (
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px]">
                        No active equipment registered for {selectedDate}. Please register equipment by Plate Number in{' '}
                        <span className="font-bold">Logistics &amp; Resources → Equipment Registry (Plates)</span>.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <select
                            value={modalEquipPlate}
                            onChange={e => setModalEquipPlate(e.target.value)}
                            className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500/30"
                          >
                            <option value="">Select registered equipment...</option>
                            {activeRegList.map(item => {
                              const norm = normalizePlateNumber(item.plateNumber);
                              const already = assignedPlateSet.has(norm);
                              const lock = lockedPlatesOnDate.get(norm);
                              const wasReleased = !already && !lock && releasedCompletedPlates.has(norm);
                              return (
                                <option key={norm} value={norm} disabled={already || Boolean(lock)}>
                                  {norm} — {item.name}{item.typeCapacity ? ` (${item.typeCapacity})` : ''}
                                  {already
                                    ? ' [Assigned here]'
                                    : lock
                                      ? ` [Locked: Sec ${lock.activitySectionId} — not completed today]`
                                      : wasReleased
                                        ? ' [Available — prev. activity completed]'
                                        : ''}
                                </option>
                              );
                            })}
                          </select>
                          <button
                            type="button"
                            onClick={handleAddSelectedPlate}
                            disabled={!modalEquipPlate || lockedPlatesOnDate.has(normalizePlateNumber(modalEquipPlate))}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg font-semibold text-xs flex items-center gap-1 cursor-pointer transition"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add
                          </button>
                        </div>
                        {lockedCount > 0 && (
                          <div className="flex items-start gap-1.5 text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md px-2 py-1.5">
                            <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>
                              {lockedCount} equipment unit{lockedCount > 1 ? 's are' : ' is'} locked on {selectedDate} until {lockedCount > 1 ? 'their' : 'its'} assigned activity is marked <strong>Completed</strong>. {lockedCount > 1 ? 'They' : 'It'} can be freely assigned on the next day without completing today&apos;s activity.
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Assigned Equipment List */}
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Assigned Equipment ({assignedList.length})
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Maintenance is counted as Breakdown on monthly aggregate reports
                    </span>
                  </div>
                  <div className="space-y-2">
                    {assignedList.length > 0 ? (
                      assignedList.map((eq, i) => (
                        <div
                          key={eq.id || i}
                          className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_auto_auto] items-center gap-2 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-blue-900 dark:text-blue-100">
                                {eq.plateNumber || 'LEGACY'}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {eq.name}
                              </span>
                            </div>
                          </div>

                          {subOptions.length > 0 ? (
                            <select
                              value={eq.subActivity || ''}
                              onChange={e => {
                                const list = [...assignedList];
                                list[i] = { ...list[i], subActivity: e.target.value };
                                setEditingActivity({ ...editingActivity, equipmentList: list });
                              }}
                              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 outline-none"
                            >
                              <option value="">Sub-activity...</option>
                              {subOptions.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={eq.subActivity || ''}
                              onChange={e => {
                                const list = [...assignedList];
                                list[i] = { ...list[i], subActivity: e.target.value };
                                setEditingActivity({ ...editingActivity, equipmentList: list });
                              }}
                              placeholder="Sub-activity / stage"
                              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 outline-none"
                            />
                          )}

                          <select
                            value={eq.status}
                            onChange={e => {
                              const list = [...assignedList];
                              list[i] = { ...list[i], status: e.target.value as SiteEquipmentStatus };
                              setEditingActivity({ ...editingActivity, equipmentList: list });
                            }}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100 outline-none"
                          >
                            <option value="Operating">Operational</option>
                            <option value="Standby">Standby</option>
                            <option value="Breakdown">Breakdown</option>
                            <option value="Maintenance">Maintenance</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              const list = assignedList.filter((_, idx) => idx !== i);
                              setEditingActivity({ ...editingActivity, equipmentList: list });
                            }}
                            title="Remove from activity"
                            className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded cursor-pointer justify-self-end"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500 italic text-center py-3 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                        No registered equipment assigned yet. Select a Plate Number above and click Add.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-between items-center gap-2">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Saved assignments sync automatically to Equipment Fleet Deployment for {selectedDate}.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsResourceModalOpen(false)}
                    className="px-3.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg font-medium text-xs cursor-pointer"
                  >
                    {assignedList.length === 0 ? 'Skip for now' : 'Close'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveRowEquipment}
                    className="px-4 py-1.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white rounded-lg font-semibold text-xs cursor-pointer"
                  >
                    Save Assignment
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: DAILY ACTIVITY TEMPLATES */}
      {isTemplateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print:hidden animate-in fade-in"
          onClick={() => setIsTemplateModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="templates-modal-title"
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-700"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-900 dark:text-white flex justify-between items-center">
              <div>
                <h3 id="templates-modal-title" className="text-sm font-bold flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" /> Daily Activity Templates
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Pre-fill common construction activities or save your current day&apos;s layout</p>
              </div>
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                aria-label="Close templates dialog"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs max-h-[70vh] overflow-y-auto text-slate-800 dark:text-slate-100">
              {/* Load Template Section */}
              <div>
                <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] mb-2.5">
                  1. Load Activity Template into {formatDisplayDate(selectedDate)}
                </h4>
                <div className="space-y-2.5">
                  {templates.map((tpl, tplIdx) => (
                    <div key={`tpl-${tpl.id}-${tplIdx}`} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-xs">{tpl.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{tpl.description}</div>
                        <div className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold mt-1">
                          Contains {tpl.activities.length} activity items
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {currentActivities.length > 0 && confirmActionKey === `load_tpl_${tpl.id}` ? (
                          <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded px-2 py-1">
                            <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">Append items?</span>
                            <button
                              type="button"
                              onClick={() => {
                                handleLoadTemplate(tpl);
                                setConfirmActionKey(null);
                              }}
                              className="text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-700 px-2 py-0.5 rounded cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmActionKey(null)}
                              className="text-[11px] text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (currentActivities.length > 0) {
                                setConfirmActionKey(`load_tpl_${tpl.id}`);
                              } else {
                                handleLoadTemplate(tpl);
                              }
                            }}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shadow-xs transition cursor-pointer"
                          >
                            Load Template
                          </button>
                        )}
                        {tpl.id.startsWith('tpl_custom_') && (
                          confirmActionKey === `del_tpl_${tpl.id}` ? (
                            <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  handleDeleteTemplate(tpl.id);
                                  setConfirmActionKey(null);
                                }}
                                className="text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmActionKey(null)}
                                className="text-[11px] text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmActionKey(`del_tpl_${tpl.id}`)}
                              className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition cursor-pointer"
                              title="Delete custom template"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save Current Day as Template Section */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <h4 className="font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px] mb-2.5">
                  2. Save Current Day ({currentActivities.length} Activities) as New Template
                </h4>
                <div className="space-y-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold mb-1">Template Name:</label>
                    <input
                      value={newTemplateName}
                      onChange={e => setNewTemplateName(e.target.value)}
                      placeholder="e.g. Km 200-215 Full Structure Package"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold mb-1">Description / Notes:</label>
                    <input
                      value={newTemplateDesc}
                      onChange={e => setNewTemplateDesc(e.target.value)}
                      placeholder="Brief description of activities included..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSaveCurrentAsTemplate}
                      disabled={!newTemplateName.trim() || currentActivities.length === 0}
                      className="px-4 py-1.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save Current as Template</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-end">
              <button
                type="button"
                onClick={() => setIsTemplateModalOpen(false)}
                className="px-4 py-1.5 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 rounded-lg font-medium text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK LOG ACTIVITY MODAL */}
      {isQuickLogModalOpen && !isReadonly && (() => {
        const quickLogStructKey = getStructureKeyForSection(quickLogSectionId);
        const quickLogStages = quickLogStructKey ? STRUCTURE_STAGE_LABELS[quickLogStructKey] : [];

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
            onClick={() => setIsQuickLogModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="quick-log-modal-title"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </div>
                  <div>
                    <h3 id="quick-log-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                      Log Daily Field Activity
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Add roadwork, RCP pipe, box culvert, slab culvert, or bridge work in one step
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsQuickLogModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition cursor-pointer"
                  aria-label="Close Quick Log modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitQuickLog} className="p-5 space-y-3.5 text-xs">
                {quickLogError && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{quickLogError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="quick-log-date"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Report Date
                    </label>
                    <input
                      id="quick-log-date"
                      type="date"
                      value={quickLogDate}
                      onChange={e => {
                        setQuickLogDate(e.target.value);
                        if (quickLogError) setQuickLogError(null);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div className="sm:col-span-7">
                    <label
                      htmlFor="quick-log-section"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Work Section or Structure
                    </label>
                    <select
                      id="quick-log-section"
                      value={quickLogSectionId}
                      onChange={e => {
                        const nextId = e.target.value;
                        const nextStructKey = getStructureKeyForSection(nextId);
                        setQuickLogSectionId(nextId);
                        setQuickLogUnit(getDefaultUnit(nextId));
                        if (nextStructKey) {
                          const nextInc = getIncompleteStructureStations(
                            activities,
                            nextStructKey,
                            quickLogDate || selectedDate,
                            project.structureStageWeights?.[nextStructKey]
                          );
                          if (nextInc.length > 0) {
                            setQuickLogStationMode('existing');
                            setQuickLogStationFrom(nextInc[0].location);
                            setQuickLogStage(nextInc[0].incompleteStages[0]?.label || STRUCTURE_STAGE_LABELS[nextStructKey][0]);
                          } else {
                            setQuickLogStationMode('new');
                            setQuickLogStationFrom('');
                            setQuickLogStage(STRUCTURE_STAGE_LABELS[nextStructKey][0]);
                          }
                        } else {
                          setQuickLogStage('');
                        }
                        setQuickLogStagePct('');
                        if (quickLogError) setQuickLogError(null);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    >
                      {roadworkSections.length > 0 && (
                        <optgroup label="Roadwork Sections">
                          {roadworkSections.map(sec => (
                            <option key={sec.id} value={sec.id}>
                              {sec.customLabel || sec.id}. {sec.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {structureSections.length > 0 && (
                        <optgroup label="Structures (Pipes, Culverts & Bridges)">
                          {structureSections.map(sec => (
                            <option key={sec.id} value={sec.id}>
                              {sec.customLabel || sec.id}. {sec.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>

                {quickLogStructKey ? (() => {
                  const activeQuickLogStation =
                    quickLogStationMode === 'existing'
                      ? quickLogIncompleteStations.find(
                          s => normalizeLocationKey(s.location) === normalizeLocationKey(quickLogStationFrom)
                        )
                      : undefined;
                  const modalStageChoices = activeQuickLogStation
                    ? activeQuickLogStation.incompleteStages.map(st => ({
                        value: st.label,
                        label: `${st.label} (${st.pct}%)`
                      }))
                    : quickLogStages.map(st => ({ value: st, label: st }));

                  return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor="quick-log-station-from"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            {quickLogIncompleteStations.length > 0 && quickLogStationMode === 'existing'
                              ? 'Incomplete Station'
                              : 'New Station / Location'}
                          </label>
                          {quickLogIncompleteStations.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                if (quickLogStationMode === 'existing') {
                                  setQuickLogStationMode('new');
                                  setQuickLogStationFrom('');
                                  setQuickLogStage(quickLogStages[0] || '');
                                } else {
                                  const first = quickLogIncompleteStations[0];
                                  setQuickLogStationMode('existing');
                                  setQuickLogStationFrom(first.location);
                                  setQuickLogStage(first.incompleteStages[0]?.label || quickLogStages[0] || '');
                                }
                              }}
                              className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              {quickLogStationMode === 'existing'
                                ? '+ New station'
                                : `Pick incomplete (${quickLogIncompleteStations.length})`}
                            </button>
                          )}
                        </div>
                        {quickLogIncompleteStations.length > 0 && quickLogStationMode === 'existing' ? (
                          <select
                            id="quick-log-station-from"
                            value={activeQuickLogStation?.location || quickLogIncompleteStations[0]?.location || ''}
                            onChange={e => {
                              const val = e.target.value;
                              if (val === '__NEW__') {
                                setQuickLogStationMode('new');
                                setQuickLogStationFrom('');
                                setQuickLogStage(quickLogStages[0] || '');
                                return;
                              }
                              setQuickLogStationMode('existing');
                              setQuickLogStationFrom(val);
                              const chosen = quickLogIncompleteStations.find(
                                s => normalizeLocationKey(s.location) === normalizeLocationKey(val)
                              );
                              if (chosen?.incompleteStages[0]) {
                                setQuickLogStage(chosen.incompleteStages[0].label);
                              }
                            }}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                          >
                            {quickLogIncompleteStations.map(st => (
                              <option key={`ql-inc-${normalizeLocationKey(st.location)}`} value={st.location}>
                                {st.location} ({st.toDatePct.toFixed(0)}% done)
                              </option>
                            ))}
                            <option value="__NEW__">+ Add new station…</option>
                          </select>
                        ) : (
                          <input
                            id="quick-log-station-from"
                            type="text"
                            autoFocus
                            value={quickLogStationFrom}
                            onChange={e => setQuickLogStationFrom(e.target.value)}
                            placeholder={getStructurePlaceholder(quickLogStructKey)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                          />
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-stage"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Construction Stage
                        </label>
                        <select
                          id="quick-log-stage"
                          value={quickLogStage || modalStageChoices[0]?.value || ''}
                          onChange={e => setQuickLogStage(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          {modalStageChoices.map(st => (
                            <option key={`ql-stage-${st.value}`} value={st.value}>{st.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="quick-log-stage-pct"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Stage Progress (%)
                        </label>
                        <input
                          id="quick-log-stage-pct"
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={quickLogStagePct}
                          onChange={e => setQuickLogStagePct(e.target.value)}
                          placeholder="0 – 100"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-status"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Status
                        </label>
                        <select
                          id="quick-log-status"
                          value={quickLogStatus}
                          onChange={e => setQuickLogStatus(e.target.value as 'Pending' | 'In Progress' | 'Completed' | 'Delayed')}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Pending">Pending</option>
                          <option value="Delayed">Delayed</option>
                        </select>
                      </div>
                    </div>
                  </>
                  );
                })() : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor="quick-log-station-from"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Station From
                        </label>
                        <input
                          id="quick-log-station-from"
                          type="text"
                          value={quickLogStationFrom}
                          onChange={e => setQuickLogStationFrom(e.target.value)}
                          placeholder="Km 0+000"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-station-to"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Station To
                        </label>
                        <input
                          id="quick-log-station-to"
                          type="text"
                          value={quickLogStationTo}
                          onChange={e => setQuickLogStationTo(e.target.value)}
                          placeholder="Km 0+500"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-side"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Side / Offset
                        </label>
                        <select
                          id="quick-log-side"
                          value={quickLogSide}
                          onChange={e => setQuickLogSide(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          <option value="Full Width">Full Width</option>
                          <option value="LHS">LHS</option>
                          <option value="RHS">RHS</option>
                          <option value="CL">CL</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label
                          htmlFor="quick-log-qty"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Quantity
                        </label>
                        <input
                          id="quick-log-qty"
                          type="number"
                          step="any"
                          min="0"
                          value={quickLogQty}
                          onChange={e => setQuickLogQty(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-unit"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Unit
                        </label>
                        <select
                          id="quick-log-unit"
                          value={quickLogUnit}
                          onChange={e => setQuickLogUnit(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          {!MEASUREMENT_UNITS.includes(quickLogUnit) && quickLogUnit && (
                            <option value={quickLogUnit}>{quickLogUnit}</option>
                          )}
                          {MEASUREMENT_UNITS.map(u => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="quick-log-status"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Status
                        </label>
                        <select
                          id="quick-log-status"
                          value={quickLogStatus}
                          onChange={e => setQuickLogStatus(e.target.value as 'Pending' | 'In Progress' | 'Completed' | 'Delayed')}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Pending">Pending</option>
                          <option value="Delayed">Delayed</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="quick-log-description"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Work Description <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="quick-log-description"
                    rows={2}
                    autoFocus={!quickLogStructKey}
                    value={quickLogDesc}
                    onChange={e => {
                      setQuickLogDesc(e.target.value);
                      if (quickLogError) setQuickLogError(null);
                    }}
                    placeholder={
                      quickLogStructKey
                        ? 'Optional notes (e.g., Pile cap concrete pouring, wingwall masonry)...'
                        : 'Optional notes (e.g., Subgrade compaction layer 3)...'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsQuickLogModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {quickLogStructKey === 'pipe'
                        ? 'Add Pipe'
                        : quickLogStructKey === 'box'
                          ? 'Add Box Culvert'
                          : quickLogStructKey === 'slab'
                            ? 'Add Slab Culvert'
                            : quickLogStructKey === 'bridge'
                              ? 'Add Bridge'
                              : 'Add Activity'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
