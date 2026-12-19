import {
  DailyActivityRecord,
  DailyEquipmentFleetItem,
  DailySiteLogEntry,
  Project,
  SiteEquipmentRegistryItem,
  SiteEquipmentStatus
} from '../types';

export const SITE_EQUIPMENT_STATUSES: SiteEquipmentStatus[] = [
  'Operating',
  'Standby',
  'Breakdown',
  'Maintenance'
];

export const STRUCTURE_SUB_ACTIVITY_OPTIONS: Record<string, string[]> = {
  '14': ['Excavation', 'Masonry inlet/outlet', 'Paved Water way', 'Pipe Installation', 'Back fill'],
  '15': ['Excavation & Blinding', 'Bottom Slab', 'Walls & Stem', 'Top Slab', 'Wingwalls & Apron', 'Backfill'],
  '16': ['Excavation & Footing', 'Abutment Walls', 'RC Deck Slab', 'Wingwalls & Parapet', 'Bed Pitching', 'Backfill'],
  '17': ['Foundation', 'Abutment', 'Pier', 'Box girder / T-girder', 'Slab', 'Approach & Bearings']
};

export function normalizePlateNumber(raw?: string | null): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function findRegistryItemByPlate(
  registry: SiteEquipmentRegistryItem[],
  plateRaw: string
): SiteEquipmentRegistryItem | undefined {
  const key = normalizePlateNumber(plateRaw);
  if (!key) return undefined;
  return registry.find(item => normalizePlateNumber(item.plateNumber) === key);
}

export function isEquipmentOnSiteOnDate(
  item: SiteEquipmentRegistryItem,
  dateStr: string
): boolean {
  if (!item.active && !item.removedDate) return false;
  if (item.registeredDate && dateStr && item.registeredDate > dateStr) return false;
  if (item.removedDate && dateStr && dateStr > item.removedDate) return false;
  return true;
}

export function getActiveEquipmentForDate(
  registry: SiteEquipmentRegistryItem[],
  dateStr: string
): SiteEquipmentRegistryItem[] {
  return registry.filter(item => isEquipmentOnSiteOnDate(item, dateStr));
}

export function statusToCounts(status: SiteEquipmentStatus): {
  operatingCount: number;
  standbyCount: number;
  breakdownCount: number;
  maintenanceCount: number;
} {
  return {
    operatingCount: status === 'Operating' ? 1 : 0,
    standbyCount: status === 'Standby' ? 1 : 0,
    breakdownCount: status === 'Breakdown' ? 1 : 0,
    maintenanceCount: status === 'Maintenance' ? 1 : 0
  };
}

export function deriveEquipmentStatus(item: DailyEquipmentFleetItem): SiteEquipmentStatus {
  if (
    item.dailyStatus === 'Operating' ||
    item.dailyStatus === 'Standby' ||
    item.dailyStatus === 'Breakdown' ||
    item.dailyStatus === 'Maintenance'
  ) {
    return item.dailyStatus;
  }
  if ((Number(item.breakdownCount) || 0) > 0) return 'Breakdown';
  if ((Number(item.maintenanceCount) || 0) > 0) return 'Maintenance';
  if ((Number(item.standbyCount) || 0) > 0) return 'Standby';
  return 'Operating';
}

export function isActivityCompleted(act?: DailyActivityRecord | null): boolean {
  if (!act) return false;
  if (act.isComplete) return true;
  if (
    act.status === 'Completed' ||
    act.status === 'Complete' ||
    act.qcStatus === 'Completed'
  ) {
    return true;
  }
  if (typeof act.structureToDateNo === 'number' && act.structureToDateNo >= 1) return true;
  if (typeof act.pipeToDatePct === 'number' && act.pipeToDatePct >= 100) return true;
  if (typeof act.bridgeToDate === 'number' && act.bridgeToDate >= 100) return true;
  return false;
}

function getRecordLocation(act: DailyActivityRecord): string {
  if (act.pipeLocation) return act.pipeLocation.trim();
  if (act.boxCulvertLocation) return act.boxCulvertLocation.trim();
  if (act.slabCulvertLocation) return act.slabCulvertLocation.trim();
  if (act.bridgeLocation) return act.bridgeLocation.trim();
  const s = (act.startStationKm || '').trim();
  const e = (act.endStationKm || '').trim();
  if (s && e && s !== e) return `${s} - ${e}`;
  return s || e || '';
}

export interface PlateActivityLock {
  plateNumber: string;
  activityId?: string;
  activitySectionId: string;
  activityName: string;
  location: string;
  subActivity?: string;
}

/**
 * Returns equipment plate numbers that are LOCKED to an uncompleted activity
 * on `dateStr`. Activities from previous/other dates NEVER lock equipment,
 * and activities marked Completed on `dateStr` immediately release their equipment.
 */
export function getActivePlateLocksForDate(
  dateStr: string,
  activitiesForDate: DailyActivityRecord[],
  equipmentFleetForDate?: DailyEquipmentFleetItem[],
  excludeActivityId?: string
): Map<string, PlateActivityLock> {
  const locks = new Map<string, PlateActivityLock>();
  const sameDayActivities = (activitiesForDate || []).filter(a => a.date === dateStr);

  // 1. Check all uncompleted activities logged on `dateStr`
  sameDayActivities.forEach(act => {
    if (excludeActivityId && act.id === excludeActivityId) return;
    if (isActivityCompleted(act)) return;

    const loc = getRecordLocation(act);
    const name = (act.activityName || '').trim() || `Sec ${act.activityType}`;
    (act.equipmentList || []).forEach(eq => {
      const plate = normalizePlateNumber(eq.plateNumber);
      if (!plate || locks.has(plate)) return;
      locks.set(plate, {
        plateNumber: plate,
        activityId: act.id,
        activitySectionId: act.activityType,
        activityName: name,
        location: loc,
        subActivity: eq.subActivity
      });
    });
  });

  // 2. Also check daily fleet deployment assignments on `dateStr`
  (equipmentFleetForDate || []).forEach(flt => {
    const plate = normalizePlateNumber(flt.plateNumber);
    if (!plate || locks.has(plate)) return;
    if (!flt.activityId && !flt.activitySectionId) return;

    if (flt.activityId) {
      if (excludeActivityId && flt.activityId === excludeActivityId) return;
      const linkedAct = sameDayActivities.find(a => a.id === flt.activityId);
      // Only lock if the linked activity exists on this date and is NOT completed yet
      if (!linkedAct || isActivityCompleted(linkedAct)) return;
      locks.set(plate, {
        plateNumber: plate,
        activityId: linkedAct.id,
        activitySectionId: linkedAct.activityType,
        activityName: (linkedAct.activityName || '').trim() || `Sec ${linkedAct.activityType}`,
        location: getRecordLocation(linkedAct) || (flt.locationStation || '').trim(),
        subActivity: flt.subActivity
      });
    } else if (flt.activitySectionId) {
      // Manual section assignment on `dateStr` (no linked activity row)
      locks.set(plate, {
        plateNumber: plate,
        activityId: undefined,
        activitySectionId: flt.activitySectionId,
        activityName: (flt.activityName || '').trim() || `Sec ${flt.activitySectionId}`,
        location: (flt.locationStation || '').trim(),
        subActivity: flt.subActivity
      });
    }
  });

  return locks;
}

/**
 * Returns plates that were assigned to a COMPLETED activity on `dateStr`
 * (useful for showing a helpful "Released (prev. completed)" hint in selectors).
 */
export function getCompletedPlatesForDate(
  dateStr: string,
  activitiesForDate: DailyActivityRecord[],
  excludeActivityId?: string
): Set<string> {
  const released = new Set<string>();
  (activitiesForDate || [])
    .filter(a => a.date === dateStr && (!excludeActivityId || a.id !== excludeActivityId) && isActivityCompleted(a))
    .forEach(act => {
      (act.equipmentList || []).forEach(eq => {
        const plate = normalizePlateNumber(eq.plateNumber);
        if (plate) released.add(plate);
      });
    });
  return released;
}

export interface MonthlyEquipmentDailyLog {
  date: string;
  status: SiteEquipmentStatus;
  hours: number;
  activity: string;
  subActivity: string;
  location: string;
  resources: string;
}

export interface MonthlyEquipmentAggregateRow {
  plateNumber: string;
  name: string;
  typeCapacity: string;
  active: boolean;
  registeredDate: string;
  removedDate?: string;
  daysOperating: number;
  daysStandby: number;
  daysBreakdown: number;        // Monthly aggregate: Breakdown + Maintenance days
  rawBreakdownDays: number;     // Original daily Breakdown days
  daysMaintenance: number;      // Original daily Maintenance days (rolled into daysBreakdown)
  totalLoggedDays: number;
  totalWorkingHours: number;
  availabilityPct: number;
  utilizationPct: number;
  lastDate: string;
  lastStatus?: SiteEquipmentStatus;
  lastActivity: string;
  lastSubActivity: string;
  lastLocation: string;
  dailyLogs: MonthlyEquipmentDailyLog[];
}

export interface MonthlyEquipmentAggregateResult {
  monthYYYYMM: string;
  rows: MonthlyEquipmentAggregateRow[];
  totalRegisteredUnits: number;
  activeUnits: number;
  removedUnits: number;
  totalOperatingDays: number;
  totalStandbyDays: number;
  totalBreakdownDays: number;    // Breakdown + Maintenance consolidated
  totalMaintenanceDays: number;  // Included inside totalBreakdownDays
  totalWorkingHours: number;
  avgUtilizationPct: number;
  avgAvailabilityPct: number;
}

export function computeMonthlyEquipmentAggregate(
  project: Project,
  targetMonthYYYYMM: string,
  liveLogs?: Record<string, DailySiteLogEntry>,
  liveRegistry?: SiteEquipmentRegistryItem[]
): MonthlyEquipmentAggregateResult {
  const registry = liveRegistry ?? project.equipmentRegistry ?? [];
  const logsMap = liveLogs ?? project.dailySiteLogs ?? {};

  const rowMap = new Map<string, MonthlyEquipmentAggregateRow>();

  const ensureRow = (
    plateNumber: string,
    seed: Partial<SiteEquipmentRegistryItem>
  ): MonthlyEquipmentAggregateRow => {
    const key = normalizePlateNumber(plateNumber);
    if (!rowMap.has(key)) {
      rowMap.set(key, {
        plateNumber: key,
        name: seed.name || 'Equipment',
        typeCapacity: seed.typeCapacity || '',
        active: seed.active ?? true,
        registeredDate: seed.registeredDate || '',
        removedDate: seed.removedDate,
        daysOperating: 0,
        daysStandby: 0,
        daysBreakdown: 0,
        rawBreakdownDays: 0,
        daysMaintenance: 0,
        totalLoggedDays: 0,
        totalWorkingHours: 0,
        availabilityPct: 0,
        utilizationPct: 0,
        lastDate: '',
        lastStatus: undefined,
        lastActivity: '',
        lastSubActivity: '',
        lastLocation: '',
        dailyLogs: []
      });
    }
    return rowMap.get(key)!;
  };

  // Seed with every equipment registered on site (or removed during/after this month)
  registry.forEach(item => {
    const norm = normalizePlateNumber(item.plateNumber);
    if (!norm) return;
    const regMonth = (item.registeredDate || '').slice(0, 7);
    const remMonth = (item.removedDate || '').slice(0, 7);
    const relevantToMonth =
      item.active ||
      !remMonth ||
      remMonth >= targetMonthYYYYMM;
    if (regMonth && regMonth > targetMonthYYYYMM) return;
    if (!relevantToMonth) return;
    ensureRow(norm, item);
  });

  // Aggregate daily logs inside the target month
  const monthEntries = Object.entries(logsMap)
    .filter(([dateKey]) => dateKey.startsWith(targetMonthYYYYMM))
    .sort(([a], [b]) => a.localeCompare(b));

  monthEntries.forEach(([dateKey, entry]) => {
    const fleet = Array.isArray(entry?.equipmentFleet) ? entry.equipmentFleet : [];
    const seenToday = new Set<string>();

    fleet.forEach(eq => {
      const normPlate = normalizePlateNumber(eq.plateNumber);
      if (!normPlate) return;
      if (seenToday.has(normPlate)) return;
      seenToday.add(normPlate);

      const regMeta = findRegistryItemByPlate(registry, normPlate);
      const row = ensureRow(normPlate, {
        name: regMeta?.name || eq.name || 'Equipment',
        typeCapacity: regMeta?.typeCapacity || eq.typeCapacity || '',
        active: regMeta?.active ?? true,
        registeredDate: regMeta?.registeredDate || dateKey,
        removedDate: regMeta?.removedDate
      });

      const status = deriveEquipmentStatus(eq);
      const hours = Math.max(0, Number(eq.workingHours) || 0);
      const activity = [
        eq.activitySectionId ? `Sec ${eq.activitySectionId}` : '',
        eq.activityName || ''
      ].filter(Boolean).join(' · ');
      const subActivity = (eq.subActivity || '').trim();
      const location = (eq.locationStation || '').trim();
      const resources = (eq.deployedResources || '').trim();

      row.totalLoggedDays += 1;
      row.totalWorkingHours += hours;
      if (status === 'Operating') {
        row.daysOperating += 1;
      } else if (status === 'Standby') {
        row.daysStandby += 1;
      } else if (status === 'Breakdown') {
        row.rawBreakdownDays += 1;
        row.daysBreakdown += 1;
      } else if (status === 'Maintenance') {
        // Monthly aggregate reporting rule: count Maintenance as Breakdown
        row.daysMaintenance += 1;
        row.daysBreakdown += 1;
      }

      row.dailyLogs.push({
        date: dateKey,
        status,
        hours,
        activity,
        subActivity,
        location,
        resources
      });

      if (!row.lastDate || dateKey >= row.lastDate) {
        row.lastDate = dateKey;
        row.lastStatus = status;
        row.lastActivity = activity;
        row.lastSubActivity = subActivity;
        row.lastLocation = location;
      }
    });
  });

  const rows = Array.from(rowMap.values()).map(row => {
    const d = row.totalLoggedDays;
    return {
      ...row,
      utilizationPct: d > 0 ? (row.daysOperating / d) * 100 : 0,
      availabilityPct: d > 0 ? ((row.daysOperating + row.daysStandby) / d) * 100 : 0
    };
  });

  rows.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.plateNumber.localeCompare(b.plateNumber);
  });

  const totalOperatingDays = rows.reduce((s, r) => s + r.daysOperating, 0);
  const totalStandbyDays = rows.reduce((s, r) => s + r.daysStandby, 0);
  const totalBreakdownDays = rows.reduce((s, r) => s + r.daysBreakdown, 0);
  const totalMaintenanceDays = rows.reduce((s, r) => s + r.daysMaintenance, 0);
  const totalWorkingHours = rows.reduce((s, r) => s + r.totalWorkingHours, 0);
  const totalLoggedDays = rows.reduce((s, r) => s + r.totalLoggedDays, 0);

  return {
    monthYYYYMM: targetMonthYYYYMM,
    rows,
    totalRegisteredUnits: rows.length,
    activeUnits: rows.filter(r => r.active).length,
    removedUnits: rows.filter(r => !r.active).length,
    totalOperatingDays,
    totalStandbyDays,
    totalBreakdownDays,
    totalMaintenanceDays,
    totalWorkingHours,
    avgUtilizationPct: totalLoggedDays > 0 ? (totalOperatingDays / totalLoggedDays) * 100 : 0,
    avgAvailabilityPct: totalLoggedDays > 0 ? ((totalOperatingDays + totalStandbyDays) / totalLoggedDays) * 100 : 0
  };
}

export function isPersonnelResourceItem(item: { category?: string; desc?: string }): boolean {
  if (item.category === 'personnel') return true;
  if (item.category === 'equipment') return false;
  const desc = (item.desc || '').toLowerCase();
  return (
    desc.includes('engineer') ||
    desc.includes('manager') ||
    desc.includes('operator') ||
    desc.includes('personnel') ||
    desc.includes('staff') ||
    desc.includes('labor') ||
    desc.includes('team') ||
    desc.includes('officer') ||
    desc.includes('surveyor')
  );
}

export const ROLLER_TONNAGE_OPTIONS = [1, 2, 3, 5, 6, 8, 10, 12, 14, 15, 16, 18, 20, 22, 25] as const;

export const STANDARD_EQUIPMENT_TYPES = [
  'Dump Truck',
  'Excavator',
  'Roller',
  'Jack Hammer',
  'Motor Grader',
  'Bulldozer',
  'Wheel Loader',
  'Backhoe Loader',
  'Water Truck',
  'Fuel / Service Truck',
  'Concrete Mixer',
  'Concrete Pump',
  'Concrete Vibrator',
  'Asphalt Paver',
  'Asphalt Distributor',
  'Chip Spreader',
  'Mobile Crane',
  'Air Compressor',
  'Low-Bed Trailer',
  'Flatbed Truck',
  'Pickup Truck',
  'Service Bus / Van',
  'Drilling Rig',
  'Rock Crusher',
  'Asphalt Plant',
  'Concrete Batching Plant',
  'Generator',
  'Water Pump',
  'Plate Compactor',
  'Welding Machine',
  'Other'
] as const;

export type StandardEquipmentType = (typeof STANDARD_EQUIPMENT_TYPES)[number];

export interface EquipmentSpellingCheckResult {
  original: string;
  corrected: string;
  hasMistake: boolean;
  changes: Array<{ from: string; to: string }>;
}

const KNOWN_EQUIPMENT_WORD_TYPOS: Record<string, string> = {
  excevator: 'excavator',
  excavater: 'excavator',
  excavetor: 'excavator',
  exacavator: 'excavator',
  excvator: 'excavator',
  escavator: 'excavator',
  excavtor: 'excavator',
  exavator: 'excavator',
  excevater: 'excavator',
  excavtors: 'excavators',
  excevators: 'excavators',
  buldozer: 'bulldozer',
  bulldoser: 'bulldozer',
  bullodozer: 'bulldozer',
  buldoser: 'bulldozer',
  bullozer: 'bulldozer',
  buldozzer: 'bulldozer',
  dozr: 'dozer',
  dozzr: 'dozer',
  dozzer: 'dozer',
  doser: 'dozer',
  gradr: 'grader',
  grder: 'grader',
  greeder: 'grader',
  greder: 'grader',
  gradder: 'grader',
  motr: 'motor',
  moter: 'motor',
  mottor: 'motor',
  rooler: 'roller',
  roler: 'roller',
  rollor: 'roller',
  rolller: 'roller',
  rollar: 'roller',
  compacter: 'compactor',
  compctor: 'compactor',
  compatcor: 'compactor',
  compator: 'compactor',
  loeder: 'loader',
  loadr: 'loader',
  loder: 'loader',
  loador: 'loader',
  looder: 'loader',
  whell: 'wheel',
  weel: 'wheel',
  whil: 'wheel',
  wheeel: 'wheel',
  truk: 'truck',
  trck: 'truck',
  trcuk: 'truck',
  turck: 'truck',
  truks: 'trucks',
  trcks: 'trucks',
  demp: 'dump',
  dummp: 'dump',
  dupm: 'dump',
  dumptruk: 'dump truck',
  dumptrk: 'dump truck',
  dumptrukcs: 'dump trucks',
  concret: 'concrete',
  concreate: 'concrete',
  concete: 'concrete',
  concrte: 'concrete',
  concrette: 'concrete',
  mixr: 'mixer',
  mixor: 'mixer',
  mixxer: 'mixer',
  mizer: 'mixer',
  asphlt: 'asphalt',
  asphat: 'asphalt',
  asphlat: 'asphalt',
  ashpalt: 'asphalt',
  asfalt: 'asphalt',
  aspalt: 'asphalt',
  pavr: 'paver',
  pavor: 'paver',
  paaver: 'paver',
  distributer: 'distributor',
  distribtor: 'distributor',
  distribter: 'distributor',
  distributtor: 'distributor',
  bitumin: 'bitumen',
  bitumne: 'bitumen',
  bituman: 'bitumen',
  spryer: 'sprayer',
  spryr: 'sprayer',
  compresor: 'compressor',
  compressr: 'compressor',
  comprssor: 'compressor',
  compresser: 'compressor',
  crain: 'crane',
  crean: 'crane',
  cran: 'crane',
  mobil: 'mobile',
  moble: 'mobile',
  moblile: 'mobile',
  jak: 'jack',
  jackk: 'jack',
  jakc: 'jack',
  jck: 'jack',
  hamer: 'hammer',
  hammar: 'hammer',
  hammr: 'hammer',
  hmmer: 'hammer',
  hammor: 'hammer',
  jakhammer: 'jackhammer',
  jackhamer: 'jackhammer',
  jackhammar: 'jackhammer',
  jackhammr: 'jackhammer',
  jakhamer: 'jackhammer',
  jackhmmer: 'jackhammer',
  backho: 'backhoe',
  bakhoe: 'backhoe',
  backhoee: 'backhoe',
  bachoe: 'backhoe',
  generater: 'generator',
  genrator: 'generator',
  genertor: 'generator',
  generetor: 'generator',
  jenerator: 'generator',
  vibrater: 'vibrator',
  vibrtor: 'vibrator',
  vibretor: 'vibrator',
  cruser: 'crusher',
  crushor: 'crusher',
  cruchser: 'crusher',
  crshur: 'crusher',
  drilng: 'drilling',
  driiling: 'drilling',
  trailor: 'trailer',
  trailr: 'trailer',
  traler: 'trailer',
  trailler: 'trailer',
  bowzr: 'bowser',
  bouser: 'bowser',
  bowsr: 'bowser',
  bowzer: 'bowser',
  tankr: 'tanker',
  tankor: 'tanker',
  tannker: 'tanker',
  tippr: 'tipper',
  tiper: 'tipper',
  tippar: 'tipper',
  pickap: 'pickup',
  pikup: 'pickup',
  pikcup: 'pickup',
  pikkup: 'pickup',
  wter: 'water',
  watr: 'water',
  watar: 'water',
  fule: 'fuel',
  feul: 'fuel',
  fuell: 'fuel',
  servce: 'service',
  servise: 'service',
  sevice: 'service',
  srvice: 'service',
  sngle: 'single',
  singl: 'single',
  singel: 'single',
  duble: 'double',
  doubl: 'double',
  doubel: 'double',
  doble: 'double',
  dubel: 'double',
  drumm: 'drum',
  dumr: 'drum',
  drom: 'drum',
  chin: 'chain',
  chan: 'chain',
  chian: 'chain',
  chaine: 'chain',
  pnumatic: 'pneumatic',
  pneumatc: 'pneumatic',
  neumatic: 'pneumatic',
  pneumatick: 'pneumatic',
  weldr: 'welder',
  weldng: 'welding',
  weilding: 'welding',
  weldeing: 'welding',
  machin: 'machine',
  machne: 'machine',
  machien: 'machine',
  mashine: 'machine',
  baching: 'batching',
  batchng: 'batching',
  bacthing: 'batching',
  eqipment: 'equipment',
  equpment: 'equipment',
  equipmnt: 'equipment',
  equipement: 'equipment',
  spreder: 'spreader',
  spreadr: 'spreader',
  spredder: 'spreader',
  flatbd: 'flatbed',
  flatbeed: 'flatbed',
  flabed: 'flatbed',
  lowbd: 'lowbed',
  lowbeed: 'lowbed',
  lobwed: 'lowbed',
  tonns: 'tons',
  tonn: 'ton',
  caterpilar: 'caterpillar',
  hyundia: 'hyundai',
  breker: 'breaker',
  braker: 'breaker',
  brekar: 'breaker',
  buss: 'bus',
  pum: 'pump',
  plnt: 'plant',
  plannt: 'plant',
  plat: 'plate'
};

const EQUIPMENT_VALID_VOCAB = Array.from(
  new Set([
    ...STANDARD_EQUIPMENT_TYPES.flatMap(t =>
      t
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
    ),
    'dump', 'dumptruck', 'trucks', 'tipper', 'excavator', 'excavators', 'crawler', 'tracked', 'track',
    'chain', 'wheel', 'wheeled', 'rubber', 'tyre', 'tire', 'steel', 'smooth', 'padfoot', 'sheepsfoot',
    'sheepfoot', 'vibratory', 'tandem', 'twin', 'single', 'double', 'triple', 'drum', 'roller', 'rollers',
    'compactor', 'compactors', 'pneumatic', 'motor', 'grader', 'graders', 'bulldozer', 'bulldozers',
    'dozer', 'dozers', 'loader', 'loaders', 'front', 'end', 'backhoe', 'skid', 'steer', 'forklift',
    'telehandler', 'water', 'tanker', 'bowser', 'fuel', 'oil', 'service', 'lube', 'truck', 'pickup',
    'pickups', 'van', 'bus', 'mini', 'ambulance', 'vehicle', 'car', 'jeep', 'station', 'wagon',
    'concrete', 'cement', 'mixer', 'mixers', 'transit', 'pump', 'pumps', 'vibrator', 'vibrators',
    'poker', 'batching', 'plant', 'silo', 'asphalt', 'bitumen', 'emulsion', 'paver', 'finisher',
    'milling', 'planer', 'distributor', 'sprayer', 'chip', 'spreader', 'sweeper', 'broom', 'crane',
    'cranes', 'mobile', 'tower', 'gantry', 'hoist', 'winch', 'air', 'compressor', 'compressors',
    'jack', 'hammer', 'jackhammer', 'jackhammers', 'rock', 'pavement', 'breaker', 'drill', 'drilling',
    'rig', 'auger', 'pile', 'piling', 'crusher', 'jaw', 'cone', 'impact', 'screen', 'screening',
    'feeder', 'conveyor', 'stone', 'aggregate', 'gravel', 'sand', 'soil', 'earth', 'road', 'bridge',
    'culvert', 'generator', 'genset', 'welding', 'welder', 'machine', 'cutter', 'saw', 'blade',
    'plate', 'rammer', 'tamper', 'trench', 'lowbed', 'low', 'bed', 'flatbed', 'flat', 'trailer',
    'trailers', 'semi', 'dewatering', 'submersible', 'centrifugal', 'sludge', 'lighting', 'light',
    'floodlight', 'survey', 'total', 'gps', 'level', 'theodolite', 'lab', 'laboratory', 'testing',
    'scale', 'weighbridge', 'equipment', 'heavy', 'hydraulic', 'electric', 'diesel', 'petrol',
    'manual', 'auto', 'automatic', 'portable', 'stationary', 'static', 'mounted', 'propelled',
    'articulated', 'rigid', 'boom', 'long', 'short', 'rear', 'side', 'high', 'self', 'hand', 'held',
    'small', 'medium', 'large', 'new', 'used', 'with', 'and', 'for', 'the', 'type', 'size', 'class',
    'model', 'capacity', 'power', 'ton', 'tons', 'tonne', 'tonnes', 'meter', 'metre', 'meters', 'unit',
    'units', 'set', 'sets', 'system', 'kit', 'cat', 'caterpillar', 'komatsu', 'sinotruk', 'howo',
    'isuzu', 'volvo', 'sany', 'xcmg', 'jcb', 'shantui', 'liugong', 'hitachi', 'hyundai', 'doosan',
    'bomag', 'dynapac', 'hamm', 'wirtgen', 'vogele', 'liebherr', 'grove', 'tadano', 'zoomlion',
    'mercedes', 'scania', 'faw', 'dongfeng', 'toyota', 'nissan', 'mitsubishi', 'ford', 'iveco',
    'deutz', 'cummins', 'perkins', 'terex', 'case', 'kobelco', 'sumitomo', 'bobcat', 'manitou',
    'ingle', 'sino', 'dumpers', 'dumper', 'haul', 'hauling', 'cargo', 'freight', 'cabin', 'doublecabin',
    'singlecabin', 'crew', 'operator', 'support', 'utility'
  ])
);

const EQUIPMENT_VOCAB_SET = new Set(EQUIPMENT_VALID_VOCAB);

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        curr[j] = Math.min(curr[j], prev[j - 1]); // adjacent transposition counts as 1
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function matchCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase();
  if (source[0] === source[0].toUpperCase()) {
    return replacement
      .split(/\s+/)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  return replacement;
}

/**
 * Checks an equipment name/description for spelling mistakes using a construction
 * equipment typo dictionary plus Levenshtein/Damerau fuzzy matching.
 */
export function checkEquipmentSpelling(rawInput?: string | null): EquipmentSpellingCheckResult {
  const original = (rawInput || '').trim();
  if (!original) {
    return { original: '', corrected: '', hasMistake: false, changes: [] };
  }

  // Handle phrase-level typo "damp truck" -> "dump truck" before tokenizing
  let working = original.replace(/\bdamp(\s+trucks?)\b/gi, (full, suffix) => {
    const fixedDump = matchCase(full.slice(0, 4), 'dump');
    return `${fixedDump}${suffix}`;
  });

  const changes: Array<{ from: string; to: string }> = [];
  if (working !== original) {
    changes.push({ from: 'damp', to: 'dump' });
  }

  const corrected = working.replace(/[A-Za-z]+/g, (token) => {
    const lower = token.toLowerCase();
    // Skip short words (unless explicitly in typo map) and already valid words
    if (KNOWN_EQUIPMENT_WORD_TYPOS[lower]) {
      const target = matchCase(token, KNOWN_EQUIPMENT_WORD_TYPOS[lower]);
      if (target.toLowerCase() !== lower) {
        changes.push({ from: token, to: target });
      }
      return target;
    }
    if (lower.length < 4 || EQUIPMENT_VOCAB_SET.has(lower)) {
      return token;
    }

    // Fuzzy match against known equipment vocabulary
    const maxDist = lower.length <= 5 ? 1 : 2;
    let bestWord = '';
    let bestDist = maxDist + 1;
    for (const candidate of EQUIPMENT_VALID_VOCAB) {
      if (Math.abs(candidate.length - lower.length) > maxDist) continue;
      if (candidate[0] !== lower[0] && Math.abs(candidate.length - lower.length) > 1) continue;
      const d = levenshteinDistance(lower, candidate);
      if (d < bestDist) {
        bestDist = d;
        bestWord = candidate;
      }
    }

    if (bestWord && bestDist <= maxDist) {
      const target = matchCase(token, bestWord);
      changes.push({ from: token, to: target });
      return target;
    }
    return token;
  });

  const cleanCorrected = corrected.replace(/\s+/g, ' ').trim();
  const hasMistake = changes.length > 0 && cleanCorrected.toLowerCase() !== original.toLowerCase();
  return {
    original,
    corrected: hasMistake ? cleanCorrected : original,
    hasMistake,
    changes
  };
}

/**
 * Infers the matching standard Equipment Type from a free-text equipment name.
 */
export function inferStandardEquipmentType(rawName?: string | null): StandardEquipmentType | '' {
  const s = normalizeEquipmentNameKey(rawName);
  if (!s) return '';
  if (s.includes('excavator')) return 'Excavator';
  if (s.includes('roller') || s.includes('compactor')) {
    if (s.includes('plate compactor') || s.includes('hand compactor')) return 'Plate Compactor';
    return 'Roller';
  }
  if (s.includes('jackhammer') || s.includes('jack hammer') || s.includes('jack-hammer') || s.includes('rock breaker') || s.includes('pavement breaker')) {
    return 'Jack Hammer';
  }
  if (/\bdump\s*-?\s*trucks?\b|\bdumptrucks?\b|\btipper/.test(s)) return 'Dump Truck';
  if (/\b(motor\s*-?\s*graders?|graders?)\b/.test(s)) return 'Motor Grader';
  if (/\b(bull\s*-?\s*dozers?|dozers?)\b/.test(s)) return 'Bulldozer';
  if (/\bback\s*-?\s*hoe/.test(s)) return 'Backhoe Loader';
  if (/\b(wheel\s*-?\s*loaders?|front\s*-?\s*end\s*-?\s*loaders?|loaders?)\b/.test(s)) return 'Wheel Loader';
  if (/\bwater\s*-?\s*(trucks?|tankers?|bowsers?)\b/.test(s)) return 'Water Truck';
  if (/\b(fuel|lube|service)\s*-?\s*(trucks?|tankers?|bowsers?)\b/.test(s)) return 'Fuel / Service Truck';
  if (/\bconcrete\s*-?\s*pump|\bpump\s*-?\s*truck/.test(s)) return 'Concrete Pump';
  if (/\bconcrete\s*-?\s*vibrator|\bvibrator/.test(s)) return 'Concrete Vibrator';
  if (/\b(concrete\s*-?\s*batch|batching\s*plant)/.test(s)) return 'Concrete Batching Plant';
  if (/\b(transit|concrete)?\s*-?\s*mixers?\b/.test(s)) return 'Concrete Mixer';
  if (/\basphalt\s*-?\s*plant/.test(s)) return 'Asphalt Plant';
  if (/\basphalt\s*-?\s*distributor|\bbitumen\s*-?\s*(distributor|sprayer)/.test(s)) return 'Asphalt Distributor';
  if (/\bchip\s*-?\s*spreader/.test(s)) return 'Chip Spreader';
  if (/\b(asphalt\s*-?\s*pavers?|pavers?|finisher)\b/.test(s)) return 'Asphalt Paver';
  if (/\bcranes?\b/.test(s)) return 'Mobile Crane';
  if (/\bcompressors?\b/.test(s)) return 'Air Compressor';
  if (/\blow\s*-?\s*bed/.test(s)) return 'Low-Bed Trailer';
  if (/\bflat\s*-?\s*bed/.test(s)) return 'Flatbed Truck';
  if (/\bpick\s*-?\s*ups?\b/.test(s)) return 'Pickup Truck';
  if (/\b(service\s*bus|mini\s*bus|\bbus\b|\bvan\b)/.test(s)) return 'Service Bus / Van';
  if (/\bdrill(ing)?\s*rig|\bwagon\s*drill/.test(s)) return 'Drilling Rig';
  if (/\bcrusher/.test(s)) return 'Rock Crusher';
  if (/\bgenerator|\bgenset/.test(s)) return 'Generator';
  if (/\bwater\s*pump|\bdewatering\s*pump/.test(s)) return 'Water Pump';
  if (/\bweld(ing|er)/.test(s)) return 'Welding Machine';
  return '';
}

export function normalizeEquipmentNameKey(raw?: string | null): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isExcavatorName(rawName?: string | null): boolean {
  const s = normalizeEquipmentNameKey(rawName);
  return s.includes('excavator');
}

export function isRollerName(rawName?: string | null): boolean {
  const s = normalizeEquipmentNameKey(rawName);
  return s.includes('roller') || s.includes('compactor');
}

function singularizeToken(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return word.slice(0, -3) + 'y';
  if (word.endsWith('sses') || word.endsWith('ss')) return word;
  if (/(ches|shes|xes|zes|ses|oes)$/.test(word) && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('us') && !word.endsWith('is')) return word.slice(0, -1);
  return word;
}

function toTitleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map(w => {
      if (/^(rcp|jcb|cat|hdt|ptr|dt|km|hp|kw)$/i.test(w)) return w.toUpperCase();
      if (/^\d/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

function parseRollerTonnage(text: string): number | undefined {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(?:tonnes?|tons?|t)\b/i);
  if (!m) return undefined;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

export interface CanonicalEquipmentTypeInfo {
  typeKey: string;
  label: string;
}

/**
 * Canonicalizes equipment names so similar/plural variants (e.g. "Dump Truck" & "Dump Trucks",
 * "Jack Hammer" & "Jackhammer") merge into a single type, while preserving explicit distinctions:
 * - Excavator with Jackhammer vs Jack Hammer (standalone) vs Chain Excavator vs Wheel Excavator
 * - Single Drum Roller vs Double Drum Roller, with tonnage (e.g. "Single Drum Roller (10 Ton)")
 */
export function canonicalizeEquipmentType(
  rawName?: string | null,
  meta?: {
    equipmentType?: string;
    typeCapacity?: string;
    excavatorType?: 'Chain' | 'Wheel' | 'With Jackhammer';
    rollerDrumType?: 'Single Drum' | 'Double Drum';
    rollerTonnage?: number;
  }
): CanonicalEquipmentTypeInfo {
  const explicitType = (meta?.equipmentType || '').trim();
  const useExplicit = explicitType && explicitType.toLowerCase() !== 'other';
  const baseSource = useExplicit ? explicitType : (rawName || '');
  const baseName = baseSource.trim().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
  if (!baseName) {
    return { typeKey: 'unspecified equipment', label: 'Unspecified Equipment' };
  }

  const combined = [baseName, rawName || '', meta?.typeCapacity || ''].join(' ').toLowerCase();
  const lowerName = baseName.toLowerCase();

  // 1. Excavator with Jackhammer / Breaker (MUST precede standalone Excavator & Jack Hammer)
  const hasExcavator = lowerName.includes('excavator');
  const hasJackhammerWord =
    lowerName.includes('jackhammer') ||
    lowerName.includes('jack hammer') ||
    lowerName.includes('jack-hammer') ||
    lowerName.includes('rock breaker') ||
    lowerName.includes('pavement breaker') ||
    /\bbreaker\b/.test(lowerName) ||
    /\bhammer\b/.test(lowerName);

  if (
    meta?.excavatorType === 'With Jackhammer' ||
    (hasExcavator && hasJackhammerWord)
  ) {
    return {
      typeKey: 'excavator with jackhammer',
      label: 'Excavator with Jackhammer'
    };
  }

  // 2. Standalone Jack Hammer
  if (
    lowerName.includes('jackhammer') ||
    lowerName.includes('jack hammer') ||
    lowerName.includes('jack-hammer') ||
    lowerName.includes('rock breaker') ||
    lowerName.includes('pavement breaker')
  ) {
    return {
      typeKey: 'jack hammer',
      label: 'Jack Hammer'
    };
  }

  // 3. Excavator (Chain vs Wheel)
  if (hasExcavator) {
    if (
      meta?.excavatorType === 'Chain' ||
      /\b(chain|crawler|tracked|track)\b/i.test(combined)
    ) {
      return { typeKey: 'chain excavator', label: 'Chain Excavator' };
    }
    if (
      meta?.excavatorType === 'Wheel' ||
      /\b(wheel|wheeled|tire|tyre|rubber)\b/i.test(combined)
    ) {
      return { typeKey: 'wheel excavator', label: 'Wheel Excavator' };
    }
    return { typeKey: 'excavator', label: 'Excavator' };
  }

  // 4. Roller (Single Drum / Double Drum + Tonnage)
  if (lowerName.includes('roller') || lowerName.includes('compactor')) {
    const drum: 'Single Drum' | 'Double Drum' | 'Pneumatic' | '' =
      meta?.rollerDrumType === 'Single Drum'
        ? 'Single Drum'
        : meta?.rollerDrumType === 'Double Drum'
          ? 'Double Drum'
          : /\b(double|twin|tandem|2\s*drum)\b/i.test(combined)
            ? 'Double Drum'
            : /\b(single|1\s*drum)\b/i.test(combined)
              ? 'Single Drum'
              : /\b(pneumatic|ptr|tyre|tire)\b/i.test(combined)
                ? 'Pneumatic'
                : '';
    const tons =
      meta?.rollerTonnage && meta.rollerTonnage > 0
        ? meta.rollerTonnage
        : parseRollerTonnage(combined);

    const baseLabel = drum ? `${drum} Roller` : 'Roller';
    const label = tons ? `${baseLabel} (${tons} Ton)` : baseLabel;
    return {
      typeKey: label.toLowerCase(),
      label
    };
  }

  // 5. Dump Truck / Dump Trucks / Tipper Trucks -> ONE group
  if (
    /\bdump\s*-?\s*trucks?\b/i.test(lowerName) ||
    /\bdumptrucks?\b/i.test(lowerName) ||
    /\btipper(?:\s+trucks?)?\b/i.test(lowerName)
  ) {
    return { typeKey: 'dump truck', label: 'Dump Truck' };
  }

  // 6. Common road construction equipment synonyms & plural consolidation
  if (/\b(bull\s*-?\s*dozers?|dozers?)\b/i.test(lowerName)) {
    return { typeKey: 'bulldozer', label: 'Bulldozer' };
  }
  if (/\b(motor\s*-?\s*graders?|graders?)\b/i.test(lowerName)) {
    return { typeKey: 'motor grader', label: 'Motor Grader' };
  }
  if (/\b(wheel\s*-?\s*loaders?|front\s*-?\s*end\s*-?\s*loaders?|loaders?)\b/i.test(lowerName)) {
    return { typeKey: 'wheel loader', label: 'Wheel Loader' };
  }
  if (/\b(water\s*-?\s*trucks?|water\s*-?\s*tankers?|water\s*-?\s*bowsers?)\b/i.test(lowerName)) {
    return { typeKey: 'water truck', label: 'Water Truck' };
  }
  if (/\b(transit\s*-?\s*(?:concrete\s*)?mixers?|concrete\s*-?\s*mixers?|mixer\s*-?\s*trucks?)\b/i.test(lowerName)) {
    return { typeKey: 'concrete mixer', label: 'Concrete Mixer' };
  }
  if (/\b(mobile\s*-?\s*cranes?|cranes?)\b/i.test(lowerName)) {
    return { typeKey: 'mobile crane', label: 'Mobile Crane' };
  }
  if (/\b(asphalt\s*-?\s*pavers?|pavers?)\b/i.test(lowerName)) {
    return { typeKey: 'asphalt paver', label: 'Asphalt Paver' };
  }
  if (/\b(air\s*-?\s*compressors?|compressors?)\b/i.test(lowerName)) {
    return { typeKey: 'air compressor', label: 'Air Compressor' };
  }
  if (/\b(low\s*-?\s*bed(?:\s+trailers?)?)\b/i.test(lowerName)) {
    return { typeKey: 'low-bed trailer', label: 'Low-Bed Trailer' };
  }
  if (/\b(fuel\s*-?\s*(?:trucks?|tankers?)|service\s*-?\s*trucks?)\b/i.test(lowerName)) {
    return { typeKey: 'fuel / service truck', label: 'Fuel / Service Truck' };
  }
  if (/\b(pick\s*-?\s*ups?(?:\s+trucks?)?)\b/i.test(lowerName)) {
    return { typeKey: 'pickup truck', label: 'Pickup Truck' };
  }
  if (/\b(back\s*-?\s*hoe(?:\s+loaders?)?s?)\b/i.test(lowerName)) {
    return { typeKey: 'backhoe loader', label: 'Backhoe Loader' };
  }

  // 7. Generic plural/punctuation normalization for any other equipment name
  const cleanedTokens = lowerName
    .replace(/\(s\)/g, '')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(singularizeToken);

  const key = cleanedTokens.join(' ') || lowerName;
  return {
    typeKey: key,
    label: toTitleCase(key)
  };
}

/**
 * Returns unique equipment names defined in the project's Equipment Mobilization table
 * (uses latest monthlyResourceRecords entry if available, falling back to project.resourceMobilization).
 */
export function getMobilizationEquipmentNames(
  project: Project,
  overrideMobList?: Array<{ category?: string; desc?: string }>
): string[] {
  let mobList: Array<{ category?: string; desc?: string }> = overrideMobList ?? (project.resourceMobilization || []);
  if (!overrideMobList && project.monthlyResourceRecords && project.monthlyResourceRecords.length > 0) {
    const sorted = [...project.monthlyResourceRecords].sort((a, b) => b.month.localeCompare(a.month));
    mobList = sorted[0]?.resourceMobilization || mobList;
  }
  const seen = new Set<string>();
  const out: string[] = [];
  mobList.forEach(item => {
    if (isPersonnelResourceItem(item)) return;
    const name = (item.desc || '').trim();
    if (!name) return;
    const key = normalizeEquipmentNameKey(name);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(name);
  });
  return out;
}

/**
 * Returns active registered plates matching a given equipment name.
 */
export function getActivePlatesByEquipmentName(
  registry: SiteEquipmentRegistryItem[] | undefined,
  equipmentName: string
): SiteEquipmentRegistryItem[] {
  const exactKey = normalizeEquipmentNameKey(equipmentName);
  if (!exactKey || !Array.isArray(registry)) return [];
  const exactMatches = registry.filter(
    item => Boolean(item.active) && normalizeEquipmentNameKey(item.name) === exactKey
  );
  if (exactMatches.length > 0) return exactMatches;
  const canonicalKey = canonicalizeEquipmentType(equipmentName).typeKey;
  return registry.filter(
    item =>
      Boolean(item.active) &&
      canonicalizeEquipmentType(item.name, item).typeKey === canonicalKey
  );
}

/**
 * Exact count of active equipment units registered on site matching `equipmentName`.
 */
export function countRegisteredEquipmentByName(
  registry: SiteEquipmentRegistryItem[] | undefined,
  equipmentName: string
): number {
  return getActivePlatesByEquipmentName(registry, equipmentName).length;
}

/**
 * Synchronizes `available` and `deficiency` on non-personnel rows inside the latest unlocked
 * Equipment Mobilization table directly from `nextRegistry` (active plates only).
 */
export function syncResourceMobilizationAvailabilityFromRegistry(
  project: Project,
  nextRegistry: SiteEquipmentRegistryItem[]
): Pick<Project, 'resourceMobilization' | 'monthlyResourceRecords'> {
  const applyToList = <T extends { category?: string; desc?: string; originalPlan: number; revisedPlan: number; available: number; deficiency: number }>(
    list: T[]
  ): T[] =>
    list.map(item => {
      if (isPersonnelResourceItem(item)) return item;
      const available = countRegisteredEquipmentByName(nextRegistry, item.desc || '');
      const plan = (Number(item.revisedPlan) || 0) > 0 ? Number(item.revisedPlan) : (Number(item.originalPlan) || 0);
      const deficiency = Math.max(0, plan - available);
      return {
        ...item,
        available,
        deficiency
      };
    });

  if (project.monthlyResourceRecords && project.monthlyResourceRecords.length > 0) {
    const sorted = [...project.monthlyResourceRecords].sort((a, b) => b.month.localeCompare(a.month));
    const latestId = sorted[0]?.id;
    const updatedRecords = project.monthlyResourceRecords.map(rec => {
      if (rec.id !== latestId || rec.isLocked) return rec;
      return {
        ...rec,
        resourceMobilization: applyToList(rec.resourceMobilization || [])
      };
    });
    const newLatest = [...updatedRecords].sort((a, b) => b.month.localeCompare(a.month))[0];
    return {
      monthlyResourceRecords: updatedRecords,
      resourceMobilization: newLatest ? newLatest.resourceMobilization : applyToList(project.resourceMobilization || [])
    };
  }

  return {
    resourceMobilization: applyToList(project.resourceMobilization || [])
  };
}

export function getProjectEquipmentRegistry(project?: Project | null): SiteEquipmentRegistryItem[] {
  if (!project) return [];
  if (Array.isArray(project.equipmentRegistry)) return project.equipmentRegistry;
  try {
    const raw = localStorage.getItem(`era_equip_registry_${project.id}`);
    return raw ? (JSON.parse(raw) as SiteEquipmentRegistryItem[]) : [];
  } catch {
    return [];
  }
}

export interface CrossProjectEquipmentConflict {
  plateNumber: string;
  projectId: string;
  projectName: string;
  equipmentName: string;
  registeredDate?: string;
}

/**
 * Checks whether `plateRaw` is currently ACTIVE on any project other than `currentProjectId`.
 * Once the equipment is removed (`active: false`) from that project's site, it may be
 * registered on another project.
 */
export function findActiveEquipmentConflictAcrossProjects(
  plateRaw: string,
  allProjects: Project[] | undefined,
  currentProjectId: string
): CrossProjectEquipmentConflict | null {
  const norm = normalizePlateNumber(plateRaw);
  if (!norm || !Array.isArray(allProjects)) return null;

  for (const proj of allProjects) {
    if (!proj || proj.id === currentProjectId) continue;
    const reg = getProjectEquipmentRegistry(proj);
    const match = reg.find(
      item => Boolean(item?.active) && normalizePlateNumber(item?.plateNumber) === norm
    );
    if (match) {
      return {
        plateNumber: norm,
        projectId: proj.id,
        projectName: proj.name || proj.id,
        equipmentName: match.name || 'Equipment',
        registeredDate: match.registeredDate
      };
    }
  }
  return null;
}

export interface GroupEquipmentUnitDetail {
  plateNumber: string;
  projectId: string;
  projectName: string;
  directorate: string;
  contractor: string;
  typeCapacity: string;
  excavatorType?: 'Chain' | 'Wheel' | 'With Jackhammer';
  rollerDrumType?: 'Single Drum' | 'Double Drum';
  rollerTonnage?: number;
  registeredDate: string;
  active: boolean;
  removedDate?: string;
}

export interface GroupEquipmentTypeSummaryRow {
  typeKey: string;
  equipmentType: string;
  plannedCount: number;
  activeCount: number;
  removedCount: number;
  deficiencyCount: number;
  readinessPct: number;
  projectCount: number;
  units: GroupEquipmentUnitDetail[];
}

export interface GroupEquipmentProjectRow {
  projectId: string;
  projectName: string;
  projectCode: string;
  directorate: string;
  contractor: string;
  consultant: string;
  region: string;
  totalPlanned: number;
  totalActive: number;
  totalRemoved: number;
  totalDeficiency: number;
  readinessPct: number;
  countsByType: Record<string, number>;
}

export interface GroupEquipmentSummaryResult {
  equipmentTypes: GroupEquipmentTypeSummaryRow[];
  projectRows: GroupEquipmentProjectRow[];
  allTypeKeys: Array<{ typeKey: string; label: string }>;
  totalProjects: number;
  projectsWithEquipment: number;
  totalPlanned: number;
  totalActive: number;
  totalRemoved: number;
  totalDeficiency: number;
  overallReadinessPct: number;
}

function getLatestMobilizationList(project: Project) {
  if (project.monthlyResourceRecords && project.monthlyResourceRecords.length > 0) {
    const sorted = [...project.monthlyResourceRecords].sort((a, b) => b.month.localeCompare(a.month));
    return sorted[0]?.resourceMobilization || project.resourceMobilization || [];
  }
  return project.resourceMobilization || [];
}

/**
 * Aggregates equipment counts (in number) across a group of projects, grouped by
 * equipment type/name from the Equipment Mobilization table and active unique plates
 * from each project's Equipment Registry.
 */
export function computeGroupEquipmentSummary(projects: Project[]): GroupEquipmentSummaryResult {
  const typeMap = new Map<string, GroupEquipmentTypeSummaryRow>();
  const projectRows: GroupEquipmentProjectRow[] = [];

  const ensureType = (
    rawName: string,
    meta?: {
      equipmentType?: string;
      typeCapacity?: string;
      excavatorType?: 'Chain' | 'Wheel' | 'With Jackhammer';
      rollerDrumType?: 'Single Drum' | 'Double Drum';
      rollerTonnage?: number;
    }
  ): GroupEquipmentTypeSummaryRow => {
    const canon = canonicalizeEquipmentType(rawName, meta);
    if (!typeMap.has(canon.typeKey)) {
      typeMap.set(canon.typeKey, {
        typeKey: canon.typeKey,
        equipmentType: canon.label,
        plannedCount: 0,
        activeCount: 0,
        removedCount: 0,
        deficiencyCount: 0,
        readinessPct: 100,
        projectCount: 0,
        units: []
      });
    }
    return typeMap.get(canon.typeKey)!;
  };

  let projectsWithEquipment = 0;

  (projects || []).forEach(proj => {
    const mobList = getLatestMobilizationList(proj);
    const registry = getProjectEquipmentRegistry(proj);
    const countsByType: Record<string, number> = {};
    const projectTypeKeys = new Set<string>();

    let projPlanned = 0;
    let projActive = 0;
    let projRemoved = 0;

    // 1. Planned counts from Equipment Mobilization table (grouped by canonical type)
    mobList.forEach(item => {
      if (isPersonnelResourceItem(item)) return;
      const name = (item.desc || '').trim();
      if (!name) return;
      const row = ensureType(name);
      const plan = (Number(item.revisedPlan) || 0) > 0
        ? (Number(item.revisedPlan) || 0)
        : (Number(item.originalPlan) || 0);
      row.plannedCount += plan;
      projPlanned += plan;
    });

    // 2. Exact active & removed counts from Equipment Registry (unique plates, grouped by canonical type)
    const seenPlatesInProj = new Set<string>();
    registry.forEach(unit => {
      const plate = normalizePlateNumber(unit.plateNumber);
      if (!plate || seenPlatesInProj.has(plate)) return;
      seenPlatesInProj.add(plate);

      const row = ensureType(unit.name || 'Unspecified Equipment', {
        equipmentType: unit.equipmentType,
        typeCapacity: unit.typeCapacity,
        excavatorType: unit.excavatorType,
        rollerDrumType: unit.rollerDrumType,
        rollerTonnage: unit.rollerTonnage
      });
      const detail: GroupEquipmentUnitDetail = {
        plateNumber: plate,
        projectId: proj.id,
        projectName: proj.name || proj.id,
        directorate: proj.programDirectorate || 'Unassigned',
        contractor: proj.contractor || 'Unassigned',
        typeCapacity: unit.typeCapacity || '',
        excavatorType: unit.excavatorType,
        rollerDrumType: unit.rollerDrumType,
        rollerTonnage: unit.rollerTonnage,
        registeredDate: unit.registeredDate || '',
        active: Boolean(unit.active),
        removedDate: unit.removedDate
      };
      row.units.push(detail);

      if (unit.active) {
        row.activeCount += 1;
        projActive += 1;
        countsByType[row.typeKey] = (countsByType[row.typeKey] || 0) + 1;
        projectTypeKeys.add(row.typeKey);
      } else {
        row.removedCount += 1;
        projRemoved += 1;
      }
    });

    projectTypeKeys.forEach(k => {
      const t = typeMap.get(k);
      if (t) t.projectCount += 1;
    });

    if (projActive > 0) projectsWithEquipment += 1;

    const projDeficiency = Math.max(0, projPlanned - projActive);
    const projReadiness = projPlanned > 0 ? Math.min(100, Math.round((projActive / projPlanned) * 100)) : (projActive > 0 ? 100 : 0);

    projectRows.push({
      projectId: proj.id,
      projectName: proj.name || proj.id,
      projectCode: proj.id || '',
      directorate: proj.programDirectorate || 'Unassigned',
      contractor: proj.contractor || 'Unassigned',
      consultant: proj.supervisionConsultant?.firmName || proj.consultant || 'Unassigned',
      region: Array.isArray(proj.regionalState)
        ? (proj.regionalState.filter(Boolean).join(', ') || 'Unassigned')
        : (proj.regionalState || 'Unassigned'),
      totalPlanned: projPlanned,
      totalActive: projActive,
      totalRemoved: projRemoved,
      totalDeficiency: projDeficiency,
      readinessPct: projReadiness,
      countsByType
    });
  });

  const equipmentTypes = Array.from(typeMap.values())
    .map(row => {
      const deficiencyCount = Math.max(0, row.plannedCount - row.activeCount);
      const readinessPct = row.plannedCount > 0
        ? Math.min(100, Math.round((row.activeCount / row.plannedCount) * 100))
        : (row.activeCount > 0 ? 100 : 0);
      return {
        ...row,
        deficiencyCount,
        readinessPct,
        units: row.units.sort((a, b) => {
          if (a.active !== b.active) return a.active ? -1 : 1;
          return a.plateNumber.localeCompare(b.plateNumber);
        })
      };
    })
    .sort((a, b) => {
      if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount;
      if (b.plannedCount !== a.plannedCount) return b.plannedCount - a.plannedCount;
      return a.equipmentType.localeCompare(b.equipmentType);
    });

  const allTypeKeys = equipmentTypes.map(t => ({
    typeKey: t.typeKey,
    label: t.equipmentType
  }));

  projectRows.sort((a, b) => {
    if (b.totalActive !== a.totalActive) return b.totalActive - a.totalActive;
    return a.projectName.localeCompare(b.projectName);
  });

  const totalPlanned = equipmentTypes.reduce((s, r) => s + r.plannedCount, 0);
  const totalActive = equipmentTypes.reduce((s, r) => s + r.activeCount, 0);
  const totalRemoved = equipmentTypes.reduce((s, r) => s + r.removedCount, 0);
  const totalDeficiency = equipmentTypes.reduce((s, r) => s + r.deficiencyCount, 0);
  const overallReadinessPct = totalPlanned > 0 ? Math.min(100, Math.round((totalActive / totalPlanned) * 100)) : (totalActive > 0 ? 100 : 0);

  return {
    equipmentTypes,
    projectRows,
    allTypeKeys,
    totalProjects: (projects || []).length,
    projectsWithEquipment,
    totalPlanned,
    totalActive,
    totalRemoved,
    totalDeficiency,
    overallReadinessPct
  };
}


