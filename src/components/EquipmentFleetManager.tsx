import React, { useMemo, useRef, useState } from 'react';
import HorizontalScrollBar from './HorizontalScrollBar';
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
  Truck,
  Wrench
} from 'lucide-react';
import {
  DailyActivityRecord,
  DailyEquipmentFleetItem,
  DailyIdleEquipmentRecord,
  DailySiteLogEntry,
  Project,
  SiteEquipmentRegistryItem,
  SiteEquipmentStatus
} from '../types';
import {
  checkEquipmentSpelling,
  computeMonthlyEquipmentAggregate,
  deriveEquipmentStatus,
  findActiveEquipmentConflictAcrossProjects,
  findRegistryItemByPlate,
  getActiveEquipmentForDate,
  getMobilizationEquipmentNames,
  inferStandardEquipmentType,
  isActivityCompleted,
  isExcavatorName,
  isRollerName,
  normalizePlateNumber,
  ROLLER_TONNAGE_OPTIONS,
  STANDARD_EQUIPMENT_TYPES,
  statusToCounts,
  STRUCTURE_SUB_ACTIVITY_OPTIONS
} from '../lib/equipmentFleetRegistry';

export interface EquipmentSectionOption {
  id: string;
  name: string;
}

interface EquipmentFleetManagerProps {
  project: Project;
  allProjects?: Project[];
  selectedDate: string;
  targetMonth: string;
  onChangeTargetMonth: (nextMonth: string) => void;
  equipmentRegistry: SiteEquipmentRegistryItem[];
  onUpdateRegistry: (nextRegistry: SiteEquipmentRegistryItem[], note: string) => void;
  equipmentFleet: DailyEquipmentFleetItem[];
  onUpdateEquipmentFleet: (nextFleet: DailyEquipmentFleetItem[], note: string) => void;
  idleEquipmentList: DailyIdleEquipmentRecord[];
  onUpdateIdleEquipment: (nextIdle: DailyIdleEquipmentRecord[], note: string) => void;
  currentActivities: DailyActivityRecord[];
  sections: EquipmentSectionOption[];
  liveDailySiteLogs?: Record<string, DailySiteLogEntry>;
  onSyncIdleFromFleet: () => void;
  isReadonly?: boolean;
}

const STATUS_STYLES: Record<SiteEquipmentStatus, { active: string; idle: string; short: string; badge: string }> = {
  Operating: {
    active: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    idle: 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40',
    short: 'Op',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  },
  Standby: {
    active: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    idle: 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/40',
    short: 'Stb',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  },
  Breakdown: {
    active: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    idle: 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40',
    short: 'Brk',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800'
  },
  Maintenance: {
    active: 'bg-purple-600 text-white border-purple-600 shadow-sm',
    idle: 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 border-slate-200 dark:border-slate-700 hover:bg-purple-50 dark:hover:bg-purple-950/40',
    short: 'Mnt',
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800'
  }
};

function getActivityLoc(a: DailyActivityRecord): string {
  if (a.pipeLocation) return a.pipeLocation.trim();
  if (a.boxCulvertLocation) return a.boxCulvertLocation.trim();
  if (a.slabCulvertLocation) return a.slabCulvertLocation.trim();
  if (a.bridgeLocation) return a.bridgeLocation.trim();
  const s = (a.startStationKm || '').trim();
  const e = (a.endStationKm || '').trim();
  if (s && e && s !== e) return `${s} - ${e}`;
  return s || e || '';
}

export const EquipmentFleetManager: React.FC<EquipmentFleetManagerProps> = ({
  project,
  allProjects = [],
  selectedDate,
  targetMonth,
  onChangeTargetMonth,
  equipmentRegistry,
  onUpdateRegistry,
  equipmentFleet,
  onUpdateEquipmentFleet,
  idleEquipmentList,
  onUpdateIdleEquipment,
  currentActivities,
  sections,
  liveDailySiteLogs,
  onSyncIdleFromFleet,
  isReadonly = false
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'monthly'>('daily');
  const dailyFleetScrollRef = useRef<HTMLDivElement | null>(null);
  const monthlyFleetScrollRef = useRef<HTMLDivElement | null>(null);
  const [showRegisterForm, setShowRegisterForm] = useState<boolean>(equipmentRegistry.length === 0);
  const [regPlate, setRegPlate] = useState<string>('');
  const [regName, setRegName] = useState<string>('');
  const [regEquipmentType, setRegEquipmentType] = useState<string>('');
  const [regCapacity, setRegCapacity] = useState<string>('');
  const [regExcavatorType, setRegExcavatorType] = useState<'' | 'Chain' | 'Wheel' | 'With Jackhammer'>('');
  const [regRollerDrum, setRegRollerDrum] = useState<'' | 'Single Drum' | 'Double Drum'>('');
  const [regRollerTon, setRegRollerTon] = useState<string>('');
  const [regError, setRegError] = useState<string>('');
  const [pendingReactivatePlate, setPendingReactivatePlate] = useState<string | null>(null);

  const [removingPlate, setRemovingPlate] = useState<string | null>(null);
  const [removalReason, setRemovalReason] = useState<string>('');
  const [showRemovedList, setShowRemovedList] = useState<boolean>(false);
  const [expandedMonthlyPlate, setExpandedMonthlyPlate] = useState<string | null>(null);
  const [legacyPlateDrafts, setLegacyPlateDrafts] = useState<Record<string, string>>({});
  const [assignmentNotice, setAssignmentNotice] = useState<string>('');

  // Official equipment names strictly sourced from Logistics & Resources → Equipment Mobilization
  const mobilizationEquipmentNames = useMemo(
    () => getMobilizationEquipmentNames(project),
    [project]
  );

  // Build clean activity dropdown options (logged today first, then standard sections)
  const activityOptions = useMemo(() => {
    const logged = currentActivities.map(a => {
      const sec = sections.find(s => s.id === a.activityType);
      const title = (a.activityName || '').trim() || sec?.name || `Sec ${a.activityType}`;
      const loc = getActivityLoc(a);
      const subAct = (
        a.pipeSelectedStage ||
        a.boxCulvertSelectedStage ||
        a.slabCulvertSelectedStage ||
        a.bridgeSelectedStage ||
        a.description ||
        ''
      ).trim();
      return {
        key: `act:${a.id}`,
        activityId: a.id,
        sectionId: a.activityType,
        activityName: title,
        subActivity: subAct,
        location: loc,
        isComplete: isActivityCompleted(a),
        label: `Sec ${a.activityType} · ${title}${loc ? ` @ ${loc}` : ''}${isActivityCompleted(a) ? ' (Completed)' : ''}`
      };
    });
    const manual = sections.map(s => ({
      key: `sec:${s.id}`,
      activityId: undefined as string | undefined,
      sectionId: s.id,
      activityName: s.name,
      subActivity: '',
      location: '',
      label: `Sec ${s.id} · ${s.name}`
    }));
    return { logged, manual };
  }, [currentActivities, sections]);

  const knownLocations = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (val?: string) => {
      const clean = (val || '').trim();
      if (!clean) return;
      const k = clean.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(clean);
    };
    currentActivities.forEach(a => add(getActivityLoc(a)));
    equipmentFleet.forEach(eq => add(eq.locationStation));
    return out;
  }, [currentActivities, equipmentFleet]);

  // Active site equipment on selectedDate
  const activeOnSite = useMemo(
    () => getActiveEquipmentForDate(equipmentRegistry, selectedDate),
    [equipmentRegistry, selectedDate]
  );

  const removedEquipment = useMemo(
    () => equipmentRegistry.filter(item => !item.active),
    [equipmentRegistry]
  );

  // Map today's fleet log by normalized plate number
  const dailyLogByPlate = useMemo(() => {
    const map = new Map<string, { item: DailyEquipmentFleetItem; idx: number }>();
    equipmentFleet.forEach((eq, idx) => {
      const norm = normalizePlateNumber(eq.plateNumber);
      if (norm && !map.has(norm)) {
        map.set(norm, { item: eq, idx });
      }
    });
    return map;
  }, [equipmentFleet]);

  // Same-day lock map: a plate assigned to an uncompleted activity on `selectedDate`
  // cannot be reassigned to a different activity until that activity is completed on `selectedDate`.
  const getLockedActivityForPlate = (plateRaw: string): {
    activityId?: string;
    sectionId: string;
    activityName: string;
    location: string;
  } | null => {
    const plate = normalizePlateNumber(plateRaw);
    if (!plate) return null;

    // Check uncompleted activities logged on `selectedDate`
    for (const act of currentActivities) {
      if (act.date !== selectedDate || isActivityCompleted(act)) continue;
      const hasPlate = (act.equipmentList || []).some(e => normalizePlateNumber(e.plateNumber) === plate);
      if (hasPlate) {
        return {
          activityId: act.id,
          sectionId: act.activityType,
          activityName: (act.activityName || '').trim() || `Sec ${act.activityType}`,
          location: getActivityLoc(act)
        };
      }
    }

    // Also check if the fleet entry itself is linked to an uncompleted activity on `selectedDate`
    const entry = dailyLogByPlate.get(plate)?.item;
    if (entry?.activityId) {
      const linked = currentActivities.find(a => a.date === selectedDate && a.id === entry.activityId);
      if (linked && !isActivityCompleted(linked)) {
        return {
          activityId: linked.id,
          sectionId: linked.activityType,
          activityName: (linked.activityName || '').trim() || `Sec ${linked.activityType}`,
          location: getActivityLoc(linked) || (entry.locationStation || '').trim()
        };
      }
    }

    return null;
  };

  // Legacy entries that do not have a plate number assigned yet
  const legacyEntries = useMemo(
    () => equipmentFleet
      .map((eq, idx) => ({ eq, idx }))
      .filter(({ eq }) => !normalizePlateNumber(eq.plateNumber)),
    [equipmentFleet]
  );

  // Summary counts for today
  const todayStats = useMemo(() => {
    let op = 0;
    let stb = 0;
    let brk = 0;
    let mnt = 0;
    let unlogged = 0;

    activeOnSite.forEach(reg => {
      const log = dailyLogByPlate.get(normalizePlateNumber(reg.plateNumber));
      if (!log) {
        unlogged += 1;
        return;
      }
      const st = deriveEquipmentStatus(log.item);
      if (st === 'Operating') op += 1;
      else if (st === 'Standby') stb += 1;
      else if (st === 'Breakdown') brk += 1;
      else if (st === 'Maintenance') mnt += 1;
    });

    // Include legacy counts in header so totals match summaryStats
    legacyEntries.forEach(({ eq }) => {
      op += Number(eq.operatingCount) || 0;
      stb += Number(eq.standbyCount) || 0;
      brk += Number(eq.breakdownCount) || 0;
      mnt += Number(eq.maintenanceCount) || 0;
    });

    return { op, stb, brk, mnt, unlogged, idleTotal: stb + brk + mnt };
  }, [activeOnSite, dailyLogByPlate, legacyEntries]);

  // Monthly aggregate by unique plate number
  const monthlyAggregate = useMemo(
    () => computeMonthlyEquipmentAggregate(project, targetMonth, liveDailySiteLogs, equipmentRegistry),
    [project, targetMonth, liveDailySiteLogs, equipmentRegistry]
  );

  const handleRegisterEquipment = () => {
    if (isReadonly) return;
    const plate = normalizePlateNumber(regPlate);
    const name = regName.trim();
    if (!plate) {
      setRegError('Plate number is required (it is the unique ID for this equipment).');
      return;
    }
    const existing = findRegistryItemByPlate(equipmentRegistry, plate);
    if (existing) {
      if (existing.active) {
        setRegError(`Plate number "${plate}" is already registered on site (${existing.name}). Duplicate plates are not allowed.`);
        setPendingReactivatePlate(null);
      } else {
        setRegError(`Plate number "${plate}" was removed on ${existing.removedDate || 'an earlier date'}. Re-activate it instead of creating a duplicate.`);
        setPendingReactivatePlate(existing.plateNumber);
      }
      return;
    }
    const crossConflict = findActiveEquipmentConflictAcrossProjects(plate, allProjects, project.id);
    if (crossConflict) {
      setRegError(
        `Plate number "${plate}" is currently active on project "${crossConflict.projectName}" (${crossConflict.equipmentName}). Remove it from that site first before registering it here.`
      );
      setPendingReactivatePlate(null);
      return;
    }
    if (!name) {
      setRegError('Please select an equipment name from the Equipment Mobilization table.');
      return;
    }
    if (mobilizationEquipmentNames.length === 0) {
      setRegError('No equipment names found in Logistics & Resources → Equipment Mobilization.');
      return;
    }

    const finalType = regEquipmentType.trim() || inferStandardEquipmentType(name) || '';
    if (!finalType) {
      setRegError('Please select an Equipment Type.');
      return;
    }

    const isExc = finalType === 'Excavator' || isExcavatorName(name);
    const isRol = finalType === 'Roller' || isRollerName(name);
    if (isExc && !regExcavatorType) {
      setRegError('Please select Excavator Type (Chain, Wheel, or With Jackhammer).');
      return;
    }
    const parsedTon = regRollerTon.trim() ? parseFloat(regRollerTon) : undefined;
    if (isRol && !regRollerDrum) {
      setRegError('Please select Roller Drum Type (Single Drum or Double Drum).');
      return;
    }
    if (isRol && (!parsedTon || !Number.isFinite(parsedTon) || parsedTon <= 0)) {
      setRegError('Please enter a valid Roller weight in Ton (e.g. 10).');
      return;
    }

    const derivedCap = regCapacity.trim() || (
      isExc && regExcavatorType
        ? (regExcavatorType === 'With Jackhammer' ? 'Excavator with Jackhammer' : `${regExcavatorType} Excavator`)
        : isRol && regRollerDrum
          ? `${regRollerDrum}${parsedTon ? ` · ${parsedTon} Ton` : ''}`
          : ''
    );

    const spell = checkEquipmentSpelling(name);
    const resolvedName = spell.hasMistake ? spell.corrected : name;

    const newItem: SiteEquipmentRegistryItem = {
      plateNumber: plate,
      name: resolvedName,
      equipmentType: finalType,
      typeCapacity: derivedCap,
      excavatorType: isExc && regExcavatorType ? regExcavatorType : undefined,
      rollerDrumType: isRol && regRollerDrum ? regRollerDrum : undefined,
      rollerTonnage: isRol && parsedTon && parsedTon > 0 ? parsedTon : undefined,
      registeredDate: selectedDate,
      active: true
    };
    const nextRegistry = [...equipmentRegistry, newItem];
    onUpdateRegistry(
      nextRegistry,
      spell.hasMistake
        ? `Registered equipment ${plate} (${resolvedName}, auto-corrected from "${name}") on site`
        : `Registered equipment ${plate} (${resolvedName}) on site`
    );

    setRegPlate('');
    setRegName('');
    setRegEquipmentType('');
    setRegCapacity('');
    setRegExcavatorType('');
    setRegRollerDrum('');
    setRegRollerTon('');
    setRegError('');
    setPendingReactivatePlate(null);
    setShowRegisterForm(false);
  };

  const handleReactivateEquipment = (plate: string) => {
    if (isReadonly) return;
    const norm = normalizePlateNumber(plate);
    const crossConflict = findActiveEquipmentConflictAcrossProjects(norm, allProjects, project.id);
    if (crossConflict) {
      setRegError(
        `Cannot re-activate "${norm}": it is currently active on project "${crossConflict.projectName}" (${crossConflict.equipmentName}). Remove it from that site first.`
      );
      return;
    }
    const nextRegistry = equipmentRegistry.map(item =>
      normalizePlateNumber(item.plateNumber) === norm
        ? { ...item, active: true, removedDate: undefined, removalReason: undefined }
        : item
    );
    onUpdateRegistry(nextRegistry, `Re-activated equipment ${norm} on site`);
    setRegError('');
    setPendingReactivatePlate(null);
    setRegPlate('');
    setRegName('');
    setRegCapacity('');
  };

  const handleRemoveFromSite = (plate: string) => {
    if (isReadonly) return;
    const norm = normalizePlateNumber(plate);
    const nextRegistry = equipmentRegistry.map(item =>
      normalizePlateNumber(item.plateNumber) === norm
        ? {
            ...item,
            active: false,
            removedDate: selectedDate,
            removalReason: removalReason.trim() || 'Demobilized from site'
          }
        : item
    );
    onUpdateRegistry(nextRegistry, `Removed equipment ${norm} from site on ${selectedDate}`);
    setRemovingPlate(null);
    setRemovalReason('');
  };

  const upsertDailyLogForPlate = (
    reg: SiteEquipmentRegistryItem,
    patch: Partial<DailyEquipmentFleetItem>,
    note: string
  ) => {
    if (isReadonly) return;
    const norm = normalizePlateNumber(reg.plateNumber);
    const existing = dailyLogByPlate.get(norm);
    const nextFleet = [...equipmentFleet];

    if (existing) {
      const merged: DailyEquipmentFleetItem = {
        ...existing.item,
        ...patch,
        plateNumber: norm,
        name: reg.name,
        typeCapacity: reg.typeCapacity || existing.item.typeCapacity
      };
      if (patch.dailyStatus) {
        Object.assign(merged, statusToCounts(patch.dailyStatus));
      }
      nextFleet[existing.idx] = merged;
    } else {
      const status: SiteEquipmentStatus = patch.dailyStatus || 'Operating';
      nextFleet.push({
        id: `eq_${norm.replace(/[^A-Z0-9]/g, '')}_${selectedDate}`,
        plateNumber: norm,
        name: reg.name,
        typeCapacity: reg.typeCapacity,
        dailyStatus: status,
        ...statusToCounts(status),
        workingHours: patch.workingHours ?? (status === 'Operating' ? 8 : 0),
        activityId: patch.activityId,
        activitySectionId: patch.activitySectionId,
        activityName: patch.activityName,
        locationStation: patch.locationStation || '',
        deployedResources: patch.deployedResources || '',
        remarks: patch.remarks || ''
      });
    }
    onUpdateEquipmentFleet(nextFleet, note);
  };

  const handleSetDailyStatus = (reg: SiteEquipmentRegistryItem, status: SiteEquipmentStatus) => {
    const existing = dailyLogByPlate.get(normalizePlateNumber(reg.plateNumber));
    const currentHours = existing ? Number(existing.item.workingHours) : undefined;
    const nextHours =
      status === 'Operating'
        ? (currentHours && currentHours > 0 ? currentHours : 8)
        : 0;
    upsertDailyLogForPlate(
      reg,
      { dailyStatus: status, workingHours: nextHours },
      `Marked ${reg.plateNumber} as ${status} on ${selectedDate}`
    );
  };

  const handleAssignActivity = (reg: SiteEquipmentRegistryItem, keyVal: string) => {
    const locked = getLockedActivityForPlate(reg.plateNumber);
    if (locked) {
      const currentKey = locked.activityId ? `act:${locked.activityId}` : `sec:${locked.sectionId}`;
      if (keyVal !== currentKey) {
        setAssignmentNotice(
          `${reg.plateNumber} is locked to Sec ${locked.sectionId} (${locked.activityName}) on ${selectedDate}. Mark that activity as Completed to reassign it today, or assign it freely on the next day.`
        );
        setTimeout(() => setAssignmentNotice(''), 6000);
        return;
      }
    }
    setAssignmentNotice('');

    if (!keyVal) {
      upsertDailyLogForPlate(
        reg,
        { activityId: undefined, activitySectionId: undefined, activityName: undefined },
        `Cleared activity for ${reg.plateNumber}`
      );
      return;
    }
    const allOpts = [...activityOptions.logged, ...activityOptions.manual];
    const match = allOpts.find(o => o.key === keyVal);
    if (!match) return;
    const existing = dailyLogByPlate.get(normalizePlateNumber(reg.plateNumber));
    upsertDailyLogForPlate(
      reg,
      {
        activityId: match.activityId,
        activitySectionId: match.sectionId,
        activityName: match.activityName,
        subActivity: match.subActivity || existing?.item.subActivity || '',
        locationStation: match.location || existing?.item.locationStation || ''
      },
      `Assigned ${reg.plateNumber} to ${match.activityName}`
    );
  };

  const handleMarkAllOperating = () => {
    if (isReadonly || activeOnSite.length === 0) return;
    const nextFleet = [...equipmentFleet];
    let added = 0;

    activeOnSite.forEach(reg => {
      const norm = normalizePlateNumber(reg.plateNumber);
      if (dailyLogByPlate.has(norm)) return;
      nextFleet.push({
        id: `eq_${norm.replace(/[^A-Z0-9]/g, '')}_${selectedDate}`,
        plateNumber: norm,
        name: reg.name,
        typeCapacity: reg.typeCapacity,
        dailyStatus: 'Operating',
        ...statusToCounts('Operating'),
        workingHours: 8,
        remarks: ''
      });
      added += 1;
    });

    if (added > 0) {
      onUpdateEquipmentFleet(nextFleet, `Marked ${added} unlogged unit(s) as Operating on ${selectedDate}`);
    }
  };

  const handleSendToIdle = (reg: SiteEquipmentRegistryItem, entry: DailyEquipmentFleetItem) => {
    const status = deriveEquipmentStatus(entry);
    const idleCat: DailyIdleEquipmentRecord['idleCategory'] =
      status === 'Breakdown'
        ? 'Mechanical Breakdown'
        : status === 'Maintenance'
          ? 'Preventive Maintenance'
          : 'Standby (No Front / Waiting)';
    const actTag = [
      entry.activitySectionId ? `Sec ${entry.activitySectionId}` : '',
      entry.activityName || ''
    ].filter(Boolean).join(' ');
    const next: DailyIdleEquipmentRecord[] = [
      ...idleEquipmentList,
      {
        id: `idle_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        equipmentName: reg.name,
        plateOrSerialNo: reg.plateNumber,
        capacityOrType: reg.typeCapacity,
        quantity: 1,
        idleCategory: idleCat,
        idleHours: Math.max(0, 8 - (Number(entry.workingHours) || 0)) || 8,
        stationLocation: entry.locationStation || '',
        reasonAndAction: [actTag, entry.remarks].filter(Boolean).join(' - ')
      }
    ];
    onUpdateIdleEquipment(next, `Logged idle record for ${reg.plateNumber}`);
  };

  const handleAssignPlateToLegacy = (idx: number, rawPlate: string) => {
    const plate = normalizePlateNumber(rawPlate);
    if (!plate) return;
    const target = equipmentFleet[idx];
    if (!target) return;

    // Register plate if not yet in registry
    if (!findRegistryItemByPlate(equipmentRegistry, plate)) {
      const crossConflict = findActiveEquipmentConflictAcrossProjects(plate, allProjects, project.id);
      if (crossConflict) {
        setAssignmentNotice(
          `Plate number "${plate}" is currently active on project "${crossConflict.projectName}" (${crossConflict.equipmentName}). Remove it from that site first before assigning it here.`
        );
        setTimeout(() => setAssignmentNotice(''), 6000);
        return;
      }
      const nextReg: SiteEquipmentRegistryItem[] = [
        ...equipmentRegistry,
        {
          plateNumber: plate,
          name: target.name || 'Equipment',
          typeCapacity: target.typeCapacity || '',
          registeredDate: selectedDate,
          active: true
        }
      ];
      onUpdateRegistry(nextReg, `Registered ${plate} from existing daily entry`);
    }

    const st = deriveEquipmentStatus(target);
    const nextFleet = equipmentFleet.map((item, i) =>
      i === idx
        ? { ...item, plateNumber: plate, dailyStatus: st, ...statusToCounts(st) }
        : item
    );
    onUpdateEquipmentFleet(nextFleet, `Assigned plate ${plate} to ${target.name}`);
    setLegacyPlateDrafts(prev => {
      const copy = { ...prev };
      delete copy[String(idx)];
      return copy;
    });
  };

  const handleExportMonthlyCsv = () => {
    const headers = [
      'Plate Number',
      'Equipment Name',
      'Type / Capacity',
      'Site Status',
      'Registered Date',
      'Removed Date',
      'Operating Days',
      'Standby Days',
      'Breakdown Days (incl. Maint.)',
      'Raw Maintenance Days',
      'Total Logged Days',
      'Total Working Hrs',
      'Utilization (%)',
      'Availability (%)',
      'Last Activity',
      'Last Sub-Activity',
      'Last Location'
    ];
    const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(escape).join(','),
      ...monthlyAggregate.rows.map(r =>
        [
          r.plateNumber,
          r.name,
          r.typeCapacity,
          r.active ? 'Active on Site' : 'Removed',
          r.registeredDate,
          r.removedDate || '',
          r.daysOperating,
          r.daysStandby,
          r.daysBreakdown,
          r.daysMaintenance,
          r.totalLoggedDays,
          r.totalWorkingHours.toFixed(1),
          r.utilizationPct.toFixed(1),
          r.availabilityPct.toFixed(1),
          r.lastActivity,
          r.lastSubActivity,
          r.lastLocation
        ].map(escape).join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Equipment_Monthly_Status_${monthlyAggregate.monthYYYYMM}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
      {/* Header */}
      <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wide">
            Equipment Fleet (Linked to Logistics &amp; Resources)
          </h3>

          {/* Clean 2-tab pill toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 print:hidden">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                viewMode === 'daily'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Daily Status ({selectedDate})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                viewMode === 'monthly'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <BarChart3 className="w-3 h-3" /> Monthly Aggregate
            </button>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2 flex-wrap print:hidden">
          {viewMode === 'daily' ? (
            <>
              <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">{todayStats.op} Op</span>
                {' · '}
                <span className="text-amber-600 dark:text-amber-400">{todayStats.stb} Stb</span>
                {' · '}
                <span className="text-rose-600 dark:text-rose-400">{todayStats.brk} Brk</span>
                {' · '}
                <span className="text-purple-600 dark:text-purple-400">{todayStats.mnt} Mnt</span>
                {todayStats.unlogged > 0 && (
                  <span className="text-slate-500"> · {todayStats.unlogged} Unlogged</span>
                )}
              </span>

              {!isReadonly && todayStats.unlogged > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllOperating}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 px-2 py-1 rounded flex items-center gap-1 cursor-pointer"
                  title="Mark all unlogged active equipment as Operating (8 hrs)"
                >
                  <Check className="w-3.5 h-3.5" /> Mark All Operating
                </button>
              )}

              {!isReadonly && todayStats.idleTotal > 0 && (
                <button
                  type="button"
                  onClick={onSyncIdleFromFleet}
                  className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 px-2 py-1 rounded flex items-center gap-1 cursor-pointer"
                  title="Copy Standby / Breakdown / Maintenance units to Idle Register"
                >
                  <Wrench className="w-3.5 h-3.5" /> Sync Idle ({todayStats.idleTotal})
                </button>
              )}

              {!isReadonly && (
                <button
                  type="button"
                  onClick={() => {
                    setShowRegisterForm(v => !v);
                    setRegError('');
                    setPendingReactivatePlate(null);
                  }}
                  className="text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" /> Register Equipment
                </button>
              )}
            </>
          ) : (
            <>
              <input
                type="month"
                value={targetMonth}
                onChange={e => onChangeTargetMonth(e.target.value)}
                className="text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-slate-800 dark:text-slate-100 outline-none"
              />
              {monthlyAggregate.rows.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportMonthlyCsv}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Simple One-Time Equipment Registration Form */}
      {viewMode === 'daily' && !isReadonly && showRegisterForm && (
        <div className="p-3 bg-blue-50/60 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 print:hidden">
          <div className="text-[11px] font-bold text-blue-900 dark:text-blue-200 mb-2">
            Register New Equipment Once (Plate Number = Unique ID until removed from site)
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-44">
              <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Plate Number (Unique ID) *
              </label>
              <input
                type="text"
                value={regPlate}
                onChange={e => {
                  setRegPlate(e.target.value.toUpperCase());
                  if (regError) setRegError('');
                  if (pendingReactivatePlate) setPendingReactivatePlate(null);
                }}
                placeholder="e.g. ET-3-45821"
                className="w-full text-xs font-mono font-bold uppercase bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Equipment Name (From Mobilization Table) *
              </label>
              {mobilizationEquipmentNames.length === 0 ? (
                <div className="text-[11px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-lg px-2.5 py-1.5">
                  Add equipment rows in Logistics &amp; Resources → Equipment Mobilization first.
                </div>
              ) : (
                <select
                  value={regName}
                  onChange={e => {
                    const val = e.target.value;
                    setRegName(val);
                    const inferred = inferStandardEquipmentType(val);
                    setRegEquipmentType(inferred);
                    if (inferred === 'Excavator' || isExcavatorName(val)) {
                      const lower = val.toLowerCase();
                      if (lower.includes('jackhammer') || lower.includes('jack hammer') || lower.includes('jack-hammer') || lower.includes('breaker') || lower.includes('hammer')) {
                        setRegExcavatorType('With Jackhammer');
                      } else if (/\b(chain|crawler|track|tracked)\b/.test(lower)) {
                        setRegExcavatorType('Chain');
                      } else if (/\b(wheel|wheeled|tire|tyre)\b/.test(lower)) {
                        setRegExcavatorType('Wheel');
                      } else {
                        setRegExcavatorType('');
                      }
                      setRegRollerDrum('');
                      setRegRollerTon('');
                    } else if (inferred === 'Roller' || isRollerName(val)) {
                      const lower = val.toLowerCase();
                      if (/\b(double|twin|tandem|2\s*drum)\b/.test(lower)) {
                        setRegRollerDrum('Double Drum');
                      } else if (/\b(single|1\s*drum)\b/.test(lower)) {
                        setRegRollerDrum('Single Drum');
                      } else {
                        setRegRollerDrum('');
                      }
                      const tonMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:tonnes?|tons?|t)\b/i);
                      setRegRollerTon(tonMatch ? tonMatch[1] : '');
                      setRegExcavatorType('');
                    } else {
                      setRegExcavatorType('');
                      setRegRollerDrum('');
                      setRegRollerTon('');
                    }
                    if (regError) setRegError('');
                  }}
                  className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                >
                  <option value="">Select from Equipment Mobilization…</option>
                  {mobilizationEquipmentNames.map(name => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="w-full sm:w-48">
              <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Equipment Type *
              </label>
              <select
                value={regEquipmentType}
                onChange={e => {
                  const val = e.target.value;
                  setRegEquipmentType(val);
                  if (val !== 'Excavator') setRegExcavatorType('');
                  if (val !== 'Roller') {
                    setRegRollerDrum('');
                    setRegRollerTon('');
                  }
                  if (regError) setRegError('');
                }}
                className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
              >
                <option value="">Select Type…</option>
                {STANDARD_EQUIPMENT_TYPES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-44">
              <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Type / Capacity
              </label>
              <input
                type="text"
                value={regCapacity}
                onChange={e => setRegCapacity(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleRegisterEquipment();
                  }
                }}
                placeholder="e.g. 20 Ton / 1.2 m³"
                className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleRegisterEquipment}
              disabled={mobilizationEquipmentNames.length === 0}
              className="h-[30px] px-3 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg flex items-center gap-1 cursor-pointer shrink-0 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Save to Site Fleet
            </button>
            {equipmentRegistry.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setShowRegisterForm(false);
                  setRegError('');
                  setPendingReactivatePlate(null);
                }}
                className="h-[30px] px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          <datalist id="fleet-roller-tonnage-options">
            {ROLLER_TONNAGE_OPTIONS.map(t => (
              <option key={t} value={t}>{t} Ton</option>
            ))}
          </datalist>

          {(() => {
            const spell = checkEquipmentSpelling(regName);
            if (!spell.hasMistake) return null;
            return (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-lg px-2.5 py-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Spelling mistake detected in &ldquo;{regName}&rdquo; — will be auto-corrected to <strong>&ldquo;{spell.corrected}&rdquo;</strong> when saved.
                </span>
              </div>
            );
          })()}

          {(regEquipmentType === 'Excavator' || isExcavatorName(regName)) && (
            <div className="mt-2 pt-2 border-t border-blue-200/70 dark:border-slate-700 flex flex-wrap items-end gap-2">
              <div className="w-full sm:w-56">
                <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                  Excavator Type *
                </label>
                <select
                  value={regExcavatorType}
                  onChange={e => {
                    setRegExcavatorType(e.target.value as '' | 'Chain' | 'Wheel' | 'With Jackhammer');
                    if (regError) setRegError('');
                  }}
                  className="w-full text-xs font-semibold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                >
                  <option value="">Select Excavator Type…</option>
                  <option value="Chain">Chain Excavator</option>
                  <option value="Wheel">Wheel Excavator</option>
                  <option value="With Jackhammer">Excavator with Jackhammer</option>
                </select>
              </div>
            </div>
          )}

          {(regEquipmentType === 'Roller' || isRollerName(regName)) && (
            <div className="mt-2 pt-2 border-t border-blue-200/70 dark:border-slate-700 flex flex-wrap items-end gap-2">
              <div className="w-full sm:w-48">
                <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                  Roller Drum Type *
                </label>
                <select
                  value={regRollerDrum}
                  onChange={e => {
                    setRegRollerDrum(e.target.value as '' | 'Single Drum' | 'Double Drum');
                    if (regError) setRegError('');
                  }}
                  className="w-full text-xs font-semibold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                >
                  <option value="">Select Drum Type…</option>
                  <option value="Single Drum">Single Drum Roller</option>
                  <option value="Double Drum">Double Drum Roller</option>
                </select>
              </div>
              <div className="w-full sm:w-36">
                <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                  Weight (Ton) *
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="100"
                  step="0.5"
                  list="fleet-roller-tonnage-options"
                  value={regRollerTon}
                  onChange={e => {
                    setRegRollerTon(e.target.value);
                    if (regError) setRegError('');
                  }}
                  placeholder="e.g. 10"
                  className="w-full text-xs font-mono font-semibold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          {regError && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{regError}</span>
              {pendingReactivatePlate && (
                <button
                  type="button"
                  onClick={() => handleReactivateEquipment(pendingReactivatePlate)}
                  className="px-2 py-0.5 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Re-activate {pendingReactivatePlate}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 1: DAILY STATUS */}
      {viewMode === 'daily' && (
        <div>
          {assignmentNotice && (
            <div className="mx-3 mt-2.5 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-2 print:hidden">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>{assignmentNotice}</span>
            </div>
          )}
          <div ref={dailyFleetScrollRef} className="overflow-x-auto">
            <datalist id="fleet-known-locations">
              {knownLocations.map(loc => (
                <option key={loc} value={loc} />
              ))}
            </datalist>

            <table className="w-full min-w-[920px] text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 w-32">Plate No.</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[140px]">Equipment</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 w-[238px] text-center">Daily Status ({selectedDate})</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[170px]">Activity</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[140px]">Sub-Activity / Stage</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 w-32">Location / Station</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 w-16 text-center">Hrs</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[140px]">Resources / Notes</th>
                  {!isReadonly && <th className="p-2 w-24 text-center print:hidden">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeOnSite.length > 0 ? activeOnSite.map(reg => {
                  const norm = normalizePlateNumber(reg.plateNumber);
                  const logMatch = dailyLogByPlate.get(norm);
                  const entry = logMatch?.item;
                  const status: SiteEquipmentStatus | null = entry ? deriveEquipmentStatus(entry) : null;
                  const isRemoving = removingPlate === norm;

                  return (
                    <tr
                      key={norm}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${
                        !status ? 'bg-slate-50/40 dark:bg-slate-900/60' : ''
                      }`}
                    >
                      {/* Plate No. */}
                      <td className="p-2 border-r border-slate-200 dark:border-slate-700 align-middle">
                        <span className="inline-block font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600">
                          {reg.plateNumber}
                        </span>
                      </td>

                      {/* Equipment Name & Capacity */}
                      <td className="p-2 border-r border-slate-200 dark:border-slate-700 align-middle">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 leading-tight">{reg.name}</div>
                        {(reg.equipmentType || reg.excavatorType || reg.rollerDrumType || reg.rollerTonnage) && (
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {reg.equipmentType && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {reg.equipmentType}
                              </span>
                            )}
                            {reg.excavatorType && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                {reg.excavatorType === 'With Jackhammer' ? 'With Jackhammer' : `${reg.excavatorType}`}
                              </span>
                            )}
                            {(reg.rollerDrumType || reg.rollerTonnage) && (
                              <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                {[reg.rollerDrumType, reg.rollerTonnage ? `${reg.rollerTonnage} Ton` : ''].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </div>
                        )}
                        {reg.typeCapacity && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">{reg.typeCapacity}</div>
                        )}
                      </td>

                      {/* 1-Click Daily Status Buttons */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle">
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {(['Operating', 'Standby', 'Breakdown', 'Maintenance'] as SiteEquipmentStatus[]).map(st => (
                            <button
                              key={st}
                              type="button"
                              disabled={isReadonly}
                              onClick={() => handleSetDailyStatus(reg, st)}
                              className={`px-2 py-1 rounded text-[10px] font-bold border transition cursor-pointer disabled:cursor-default ${
                                status === st ? STATUS_STYLES[st].active : STATUS_STYLES[st].idle
                              }`}
                            >
                              {st === 'Maintenance' ? 'Maint' : st === 'Breakdown' ? 'Brk' : st}
                            </button>
                          ))}
                        </div>
                        {!status && (
                          <div className="text-[9px] text-center text-slate-400 italic mt-0.5">Not logged today</div>
                        )}
                      </td>

                      {/* Activity Dropdown */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle">
                        {(() => {
                          const locked = getLockedActivityForPlate(reg.plateNumber);
                          const effectiveValue = locked
                            ? (locked.activityId ? `act:${locked.activityId}` : `sec:${locked.sectionId}`)
                            : entry?.activityId
                              ? `act:${entry.activityId}`
                              : entry?.activitySectionId
                                ? `sec:${entry.activitySectionId}`
                                : '';
                          return (
                            <div>
                              <select
                                disabled={isReadonly || Boolean(locked)}
                                value={effectiveValue}
                                onChange={e => handleAssignActivity(reg, e.target.value)}
                                title={
                                  locked
                                    ? `Locked to Sec ${locked.sectionId} (${locked.activityName}) until completed on ${selectedDate}. Free on next day.`
                                    : 'Assign activity for this equipment'
                                }
                                className={`w-full text-[11px] border rounded px-1.5 py-1 outline-none ${
                                  locked
                                    ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 cursor-not-allowed'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:border-blue-500'
                                }`}
                              >
                                <option value="">Select activity…</option>
                                {activityOptions.logged.length > 0 && (
                                  <optgroup label={`Logged on ${selectedDate}`}>
                                    {activityOptions.logged.map(opt => (
                                      <option key={opt.key} value={opt.key}>{opt.label}</option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="Standard Sections">
                                  {activityOptions.manual.map(opt => (
                                    <option key={opt.key} value={opt.key}>{opt.label}</option>
                                  ))}
                                </optgroup>
                              </select>
                              {locked && (
                                <div className="mt-0.5 flex items-center gap-1 text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                                  <Lock className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">Locked until completed today</span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Sub-Activity / Stage */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle">
                        {(() => {
                          const stageOpts = entry?.activitySectionId
                            ? STRUCTURE_SUB_ACTIVITY_OPTIONS[entry.activitySectionId]
                            : undefined;
                          if (stageOpts && stageOpts.length > 0) {
                            return (
                              <select
                                disabled={isReadonly}
                                value={entry?.subActivity || ''}
                                onChange={e => upsertDailyLogForPlate(reg, { subActivity: e.target.value }, `Updated sub-activity for ${reg.plateNumber}`)}
                                className="w-full text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500"
                              >
                                <option value="">Select stage…</option>
                                {stageOpts.map(st => (
                                  <option key={st} value={st}>{st}</option>
                                ))}
                              </select>
                            );
                          }
                          return (
                            <input
                              type="text"
                              disabled={isReadonly}
                              value={entry?.subActivity || ''}
                              onChange={e => upsertDailyLogForPlate(reg, { subActivity: e.target.value }, `Updated sub-activity for ${reg.plateNumber}`)}
                              placeholder="Sub-activity…"
                              className="w-full text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500"
                            />
                          );
                        })()}
                      </td>

                      {/* Location / Station */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle">
                        <div className="relative flex items-center">
                          <MapPin className="w-3 h-3 text-slate-400 absolute left-1.5 pointer-events-none" />
                          <input
                            type="text"
                            list="fleet-known-locations"
                            disabled={isReadonly}
                            value={entry?.locationStation || ''}
                            onChange={e => upsertDailyLogForPlate(reg, { locationStation: e.target.value }, `Updated location for ${reg.plateNumber}`)}
                            placeholder="Stn / Km…"
                            className="w-full text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded pl-5 pr-1.5 py-1 text-blue-700 dark:text-blue-300 outline-none focus:border-blue-500"
                          />
                        </div>
                      </td>

                      {/* Working Hours */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle text-center">
                        <input
                          type="number"
                          min={0}
                          max={24}
                          step={0.5}
                          disabled={isReadonly}
                          value={entry ? entry.workingHours : ''}
                          placeholder="0"
                          onChange={e => {
                            const val = Math.max(0, Math.min(24, parseFloat(e.target.value) || 0));
                            upsertDailyLogForPlate(reg, { workingHours: val }, `Updated hours for ${reg.plateNumber}`);
                          }}
                          className="w-full text-center text-[11px] font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1 py-1 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Resources / Notes */}
                      <td className="p-1.5 border-r border-slate-200 dark:border-slate-700 align-middle">
                        <input
                          type="text"
                          disabled={isReadonly}
                          value={entry?.deployedResources || entry?.remarks || ''}
                          onChange={e => upsertDailyLogForPlate(reg, { deployedResources: e.target.value, remarks: e.target.value }, `Updated resources/notes for ${reg.plateNumber}`)}
                          placeholder="Operator, crew, fuel, fault…"
                          className="w-full text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-1 text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500"
                        />
                      </td>

                      {/* Actions */}
                      {!isReadonly && (
                        <td className="p-1.5 text-center align-middle print:hidden">
                          {isRemoving ? (
                            <div className="flex flex-col gap-1 bg-rose-50 dark:bg-rose-950/50 p-1 rounded border border-rose-200 dark:border-rose-800">
                              <input
                                type="text"
                                value={removalReason}
                                onChange={e => setRemovalReason(e.target.value)}
                                placeholder="Reason (opt.)"
                                className="w-full text-[10px] px-1 py-0.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 rounded outline-none"
                              />
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFromSite(reg.plateNumber)}
                                  className="text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-700 px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRemovingPlate(null);
                                    setRemovalReason('');
                                  }}
                                  className="text-[10px] text-slate-600 dark:text-slate-300 px-1 cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1">
                              {entry && status && status !== 'Operating' && (
                                <button
                                  type="button"
                                  onClick={() => handleSendToIdle(reg, entry)}
                                  className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded hover:bg-amber-100 cursor-pointer"
                                  title="Add to Idle Equipment Register"
                                >
                                  + Idle
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setRemovingPlate(norm)}
                                className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded cursor-pointer"
                                title="Remove equipment from site (keeps past monthly history)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={isReadonly ? 8 : 9} className="p-5 text-center text-slate-500 dark:text-slate-400">
                      No active equipment registered on site yet. Register each machine once in <strong>Logistics &amp; Resources → Equipment Registry (Plates)</strong> (or click <strong>+ Register Equipment</strong> above) using its unique <strong>Plate Number</strong>.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <HorizontalScrollBar targetRef={dailyFleetScrollRef} label="equipment fleet" />

          {/* Legacy entries without plate number (backward compatibility) */}
          {legacyEntries.length > 0 && (
            <div className="border-t border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-2.5">
              <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-1.5">
                Existing Entries Without Plate Number ({legacyEntries.length}) — assign a plate number to track monthly aggregates:
              </div>
              <div className="space-y-1.5">
                {legacyEntries.map(({ eq, idx }) => (
                  <div key={eq.id || idx} className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/50 rounded px-2.5 py-1.5 text-xs">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{eq.name}</span>
                      {eq.typeCapacity && <span className="text-slate-500"> · {eq.typeCapacity}</span>}
                      {eq.locationStation && <span className="text-blue-600 dark:text-blue-400 font-mono text-[11px]"> @ {eq.locationStation}</span>}
                    </div>
                    {!isReadonly && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={legacyPlateDrafts[String(idx)] || ''}
                          onChange={e => setLegacyPlateDrafts(prev => ({ ...prev, [String(idx)]: e.target.value.toUpperCase() }))}
                          placeholder="Plate No."
                          className="w-28 text-[11px] font-mono uppercase bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleAssignPlateToLegacy(idx, legacyPlateDrafts[String(idx)] || '')}
                          className="text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-700 px-2 py-0.5 rounded cursor-pointer"
                        >
                          Assign
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = equipmentFleet.filter((_, i) => i !== idx);
                            onUpdateEquipmentFleet(next, 'Removed legacy equipment entry');
                          }}
                          className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                          title="Delete legacy entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Removed Equipment Drawer */}
          {removedEquipment.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 print:hidden">
              <button
                type="button"
                onClick={() => setShowRemovedList(v => !v)}
                className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1 cursor-pointer hover:text-slate-900 dark:hover:text-white"
              >
                {showRemovedList ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                Removed from Site ({removedEquipment.length}) — history preserved for monthly reports
              </button>
              {showRemovedList && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {removedEquipment.map(item => (
                    <div key={item.plateNumber} className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-700 dark:text-slate-200 truncate">{item.plateNumber}</div>
                        <div className="text-[11px] text-slate-500 truncate">{item.name} · Removed {item.removedDate || '-'}</div>
                      </div>
                      {!isReadonly && (
                        <button
                          type="button"
                          onClick={() => handleReactivateEquipment(item.plateNumber)}
                          className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer shrink-0 hover:bg-emerald-100"
                        >
                          <RotateCcw className="w-3 h-3" /> Return
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MONTHLY AGGREGATE STATUS BY PLATE NUMBER */}
      {viewMode === 'monthly' && (
        <div>
          {/* Compact KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-slate-500">Tracked Plates</div>
              <div className="text-base font-extrabold text-slate-900 dark:text-white font-mono">
                {monthlyAggregate.totalRegisteredUnits}
                <span className="text-[10px] font-normal text-slate-500 ml-1">({monthlyAggregate.activeUnits} active)</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 rounded-lg px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Operating Days</div>
              <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 font-mono">
                {monthlyAggregate.totalOperatingDays}
                <span className="text-[10px] font-normal text-slate-500 ml-1">({monthlyAggregate.totalWorkingHours.toFixed(1)} hrs)</span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 rounded-lg px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">Breakdown Days*</div>
              <div className="text-base font-extrabold text-rose-700 dark:text-rose-300 font-mono">
                {monthlyAggregate.totalBreakdownDays}
                <span className="text-[10px] font-normal text-slate-500 ml-1">
                  ({monthlyAggregate.totalBreakdownDays - monthlyAggregate.totalMaintenanceDays}B + {monthlyAggregate.totalMaintenanceDays}M)
                </span>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/60 rounded-lg px-3 py-2">
              <div className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400">Avg Utilization</div>
              <div className="text-base font-extrabold text-blue-700 dark:text-blue-300 font-mono">
                {monthlyAggregate.avgUtilizationPct.toFixed(1)}%
                <span className="text-[10px] font-normal text-slate-500 ml-1">Avail {monthlyAggregate.avgAvailabilityPct.toFixed(0)}%</span>
              </div>
            </div>
          </div>
          <div className="px-3 py-1.5 bg-amber-50/70 dark:bg-amber-950/25 border-b border-amber-200/70 dark:border-amber-900/40 text-[11px] text-amber-800 dark:text-amber-300">
            *Monthly Aggregate Rule: Daily <strong>Maintenance</strong> status is counted as <strong>Breakdown</strong> on monthly reports (individual daily logs still preserve the original Maintenance status below).
          </div>

          <div ref={monthlyFleetScrollRef} className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 w-36">Plate No.</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 min-w-[150px]">Equipment</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-24">Site Status</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-20 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300">Op. Days</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-20 bg-amber-50/40 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300">Stb. Days</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-28 bg-rose-50/40 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300" title="Includes Maintenance days">Brk. Days*</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-20">Total Hrs</th>
                  <th className="p-2 border-r border-slate-200 dark:border-slate-700 text-center w-24">Utilization</th>
                  <th className="p-2 min-w-[180px]">Last Activity &amp; Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthlyAggregate.rows.length > 0 ? monthlyAggregate.rows.map(row => {
                  const isExpanded = expandedMonthlyPlate === row.plateNumber;
                  return (
                    <React.Fragment key={row.plateNumber}>
                      <tr
                        onClick={() => setExpandedMonthlyPlate(isExpanded ? null : row.plateNumber)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition"
                      >
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white">
                          <span className="inline-flex items-center gap-1">
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                            {row.plateNumber}
                          </span>
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">{row.name}</div>
                          {row.typeCapacity && <div className="text-[10px] text-slate-500">{row.typeCapacity}</div>}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center">
                          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            row.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-600'
                          }`}>
                            {row.active ? 'Active' : `Removed ${row.removedDate || ''}`}
                          </span>
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-emerald-700 dark:text-emerald-300">{row.daysOperating}</td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-amber-700 dark:text-amber-300">{row.daysStandby}</td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-rose-700 dark:text-rose-300">
                          {row.daysBreakdown}
                          {row.daysMaintenance > 0 && (
                            <span className="block text-[9px] font-normal text-purple-600 dark:text-purple-400">
                              incl. {row.daysMaintenance} Maint.
                            </span>
                          )}
                        </td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-mono font-semibold text-blue-700 dark:text-blue-300">{row.totalWorkingHours.toFixed(1)} h</td>
                        <td className="p-2 border-r border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-slate-800 dark:text-slate-100">
                          {row.totalLoggedDays > 0 ? `${row.utilizationPct.toFixed(0)}%` : '—'}
                        </td>
                        <td className="p-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {row.lastActivity || row.lastLocation ? (
                            <>
                              <div className="truncate max-w-[240px]">
                                {row.lastActivity || '-'}
                                {row.lastSubActivity ? ` · ${row.lastSubActivity}` : ''}
                              </div>
                              {row.lastLocation && <div className="font-mono text-[10px] text-blue-600 dark:text-blue-400">@ {row.lastLocation}</div>}
                            </>
                          ) : (
                            <span className="italic text-slate-400">No logs in {targetMonth}</span>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-800/30">
                          <td colSpan={9} className="px-4 py-2.5">
                            {row.dailyLogs.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {row.dailyLogs.map(log => (
                                  <div
                                    key={log.date}
                                    className={`text-[10px] px-2 py-1 rounded border ${STATUS_STYLES[log.status].badge}`}
                                    title={[log.activity, log.subActivity, log.location && `@ ${log.location}`, log.resources].filter(Boolean).join(' · ')}
                                  >
                                    <span className="font-mono font-bold">{log.date.slice(5)}</span>
                                    {' · '}
                                    <span>{log.status === 'Maintenance' ? 'Maintenance (→ Brk)' : log.status}</span>
                                    {' · '}
                                    <span className="font-mono">{log.hours}h</span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] italic text-slate-500">
                                No daily status logs recorded for {row.plateNumber} in {targetMonth}.
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                }) : (
                  <tr>
                    <td colSpan={9} className="p-5 text-center text-slate-400 italic">
                      No equipment registered for {targetMonth}. Register equipment in Logistics &amp; Resources → Equipment Registry (Plates).
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <HorizontalScrollBar targetRef={monthlyFleetScrollRef} label="monthly equipment" />
        </div>
      )}
    </div>
  );
};
