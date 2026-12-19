import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck
} from 'lucide-react';
import { Project, SiteEquipmentRegistryItem } from '../types';
import {
  checkEquipmentSpelling,
  findActiveEquipmentConflictAcrossProjects,
  findRegistryItemByPlate,
  getMobilizationEquipmentNames,
  inferStandardEquipmentType,
  isExcavatorName,
  isRollerName,
  normalizeEquipmentNameKey,
  normalizePlateNumber,
  ROLLER_TONNAGE_OPTIONS,
  STANDARD_EQUIPMENT_TYPES,
  syncResourceMobilizationAvailabilityFromRegistry
} from '../lib/equipmentFleetRegistry';

interface EquipmentRegistrySubPageProps {
  project: Project;
  allProjects?: Project[];
  onUpdateProject: (fields: Partial<Project>, note: string) => void;
  onGoToMobilization?: () => void;
  isReadonly?: boolean;
}

export const EquipmentRegistrySubPage: React.FC<EquipmentRegistrySubPageProps> = ({
  project,
  allProjects = [],
  onUpdateProject,
  onGoToMobilization,
  isReadonly = false
}) => {
  const registry: SiteEquipmentRegistryItem[] = useMemo(() => {
    if (Array.isArray(project.equipmentRegistry)) return project.equipmentRegistry;
    try {
      const raw = localStorage.getItem(`era_equip_registry_${project.id}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, [project.id, project.equipmentRegistry]);

  // Official equipment names strictly sourced from the Equipment Mobilization table
  const mobilizationEquipmentNames = useMemo(
    () => getMobilizationEquipmentNames(project),
    [project]
  );
  const mobilizationNameKeySet = useMemo(
    () => new Set(mobilizationEquipmentNames.map(n => normalizeEquipmentNameKey(n))),
    [mobilizationEquipmentNames]
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [plateInput, setPlateInput] = useState<string>('');
  const [nameInput, setNameInput] = useState<string>('');
  const [equipmentTypeInput, setEquipmentTypeInput] = useState<string>('');
  const [capacityInput, setCapacityInput] = useState<string>('');
  const [excavatorTypeInput, setExcavatorTypeInput] = useState<'' | 'Chain' | 'Wheel' | 'With Jackhammer'>('');
  const [rollerDrumInput, setRollerDrumInput] = useState<'' | 'Single Drum' | 'Double Drum'>('');
  const [rollerTonInput, setRollerTonInput] = useState<string>('');
  const [resourcesInput, setResourcesInput] = useState<string>('');
  const [mobilizedDate, setMobilizedDate] = useState<string>(todayIso);
  const [formError, setFormError] = useState<string>('');
  const [pendingReactivate, setPendingReactivate] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'REMOVED'>('ALL');
  const [removingPlate, setRemovingPlate] = useState<string | null>(null);
  const [removalDate, setRemovalDate] = useState<string>(todayIso);
  const [removalReason, setRemovalReason] = useState<string>('');

  const persistRegistry = (next: SiteEquipmentRegistryItem[], note: string) => {
    try {
      localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(next));
    } catch {}
    const mobSync = syncResourceMobilizationAvailabilityFromRegistry(project, next);
    onUpdateProject({ equipmentRegistry: next, ...mobSync }, note);
  };

  const handleFixMobilizationSpelling = (oldName: string, correctedName: string) => {
    if (isReadonly) return;
    const oldKey = normalizeEquipmentNameKey(oldName);
    if (!oldKey || !correctedName.trim()) return;
    const nextReg = registry.map(r =>
      normalizeEquipmentNameKey(r.name) === oldKey ? { ...r, name: correctedName } : r
    );
    try {
      localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(nextReg));
    } catch {}
    const fixMobList = <T extends { desc?: string; originalPlan: number; revisedPlan: number; available: number; deficiency: number }>(list: T[]) =>
      list.map(m =>
        normalizeEquipmentNameKey(m.desc) === oldKey ? { ...m, desc: correctedName } : m
      );
    const updatedProject: Project = {
      ...project,
      resourceMobilization: fixMobList(project.resourceMobilization || []),
      monthlyResourceRecords: project.monthlyResourceRecords
        ? project.monthlyResourceRecords.map(rec => ({
            ...rec,
            resourceMobilization: fixMobList(rec.resourceMobilization || [])
          }))
        : undefined
    };
    const mobSync = syncResourceMobilizationAvailabilityFromRegistry(updatedProject, nextReg);
    onUpdateProject(
      { equipmentRegistry: nextReg, ...mobSync },
      `Corrected equipment spelling: "${oldName}" → "${correctedName}"`
    );
    if (normalizeEquipmentNameKey(nameInput) === oldKey) {
      setNameInput(correctedName);
      const inferred = inferStandardEquipmentType(correctedName);
      if (inferred && !equipmentTypeInput) setEquipmentTypeInput(inferred);
    }
  };

  const handleRegister = () => {
    if (isReadonly) return;
    const plate = normalizePlateNumber(plateInput);
    const name = nameInput.trim();
    if (!plate) {
      setFormError('Plate number is required (it is the unique ID for the equipment).');
      return;
    }
    const existing = findRegistryItemByPlate(registry, plate);
    if (existing) {
      if (existing.active) {
        setFormError(`Plate number "${plate}" is already registered on site (${existing.name}). Duplicate plates are not allowed.`);
        setPendingReactivate(null);
      } else {
        setFormError(`Plate number "${plate}" was removed on ${existing.removedDate || 'an earlier date'}. Re-activate it below instead of duplicating.`);
        setPendingReactivate(existing.plateNumber);
      }
      return;
    }
    const crossConflict = findActiveEquipmentConflictAcrossProjects(plate, allProjects, project.id);
    if (crossConflict) {
      setFormError(
        `Plate number "${plate}" is currently active on project "${crossConflict.projectName}" (${crossConflict.equipmentName}). Remove it from that site first before registering it here.`
      );
      setPendingReactivate(null);
      return;
    }
    if (!name) {
      setFormError('Please select an equipment name from the Equipment Mobilization table.');
      return;
    }
    if (mobilizationEquipmentNames.length === 0) {
      setFormError('No equipment names found in Equipment Mobilization. Please add machinery rows there first.');
      return;
    }

    const finalType = equipmentTypeInput.trim() || inferStandardEquipmentType(name) || '';
    if (!finalType) {
      setFormError('Please select an Equipment Type.');
      return;
    }

    const isExc = finalType === 'Excavator' || isExcavatorName(name);
    const isRol = finalType === 'Roller' || isRollerName(name);
    if (isExc && !excavatorTypeInput) {
      setFormError('Please select Excavator Type (Chain, Wheel, or With Jackhammer).');
      return;
    }
    const parsedTon = rollerTonInput.trim() ? parseFloat(rollerTonInput) : undefined;
    if (isRol && !rollerDrumInput) {
      setFormError('Please select Roller Drum Type (Single Drum or Double Drum).');
      return;
    }
    if (isRol && (!parsedTon || !Number.isFinite(parsedTon) || parsedTon <= 0)) {
      setFormError('Please enter a valid Roller weight in Ton (e.g. 10).');
      return;
    }

    const derivedCap = capacityInput.trim() || (
      isExc && excavatorTypeInput
        ? (excavatorTypeInput === 'With Jackhammer' ? 'Excavator with Jackhammer' : `${excavatorTypeInput} Excavator`)
        : isRol && rollerDrumInput
          ? `${rollerDrumInput}${parsedTon ? ` · ${parsedTon} Ton` : ''}`
          : ''
    );

    const spell = checkEquipmentSpelling(name);
    const resolvedName = spell.hasMistake ? spell.corrected : name;

    const newItem: SiteEquipmentRegistryItem = {
      plateNumber: plate,
      name: resolvedName,
      equipmentType: finalType,
      typeCapacity: derivedCap,
      excavatorType: isExc && excavatorTypeInput ? excavatorTypeInput : undefined,
      rollerDrumType: isRol && rollerDrumInput ? rollerDrumInput : undefined,
      rollerTonnage: isRol && parsedTon && parsedTon > 0 ? parsedTon : undefined,
      defaultResources: resourcesInput.trim() || undefined,
      registeredDate: mobilizedDate || todayIso,
      active: true
    };
    if (spell.hasMistake) {
      const oldKey = normalizeEquipmentNameKey(name);
      const fixMobList = <T extends { desc?: string; originalPlan: number; revisedPlan: number; available: number; deficiency: number }>(list: T[]) =>
        list.map(m => (normalizeEquipmentNameKey(m.desc) === oldKey ? { ...m, desc: resolvedName } : m));
      const updatedProject: Project = {
        ...project,
        resourceMobilization: fixMobList(project.resourceMobilization || []),
        monthlyResourceRecords: project.monthlyResourceRecords
          ? project.monthlyResourceRecords.map(rec => ({
              ...rec,
              resourceMobilization: fixMobList(rec.resourceMobilization || [])
            }))
          : undefined
      };
      const nextReg = [...registry, newItem];
      try {
        localStorage.setItem(`era_equip_registry_${project.id}`, JSON.stringify(nextReg));
      } catch {}
      const mobSync = syncResourceMobilizationAvailabilityFromRegistry(updatedProject, nextReg);
      onUpdateProject(
        { equipmentRegistry: nextReg, ...mobSync },
        `Registered site equipment ${plate} (${resolvedName}, auto-corrected from "${name}")`
      );
    } else {
      persistRegistry([...registry, newItem], `Registered site equipment ${plate} (${resolvedName})`);
    }
    setPlateInput('');
    setNameInput('');
    setEquipmentTypeInput('');
    setCapacityInput('');
    setExcavatorTypeInput('');
    setRollerDrumInput('');
    setRollerTonInput('');
    setResourcesInput('');
    setFormError('');
    setPendingReactivate(null);
  };

  const handleUpdateItem = (plate: string, patch: Partial<SiteEquipmentRegistryItem>, note: string) => {
    if (isReadonly) return;
    const norm = normalizePlateNumber(plate);
    const next = registry.map(item =>
      normalizePlateNumber(item.plateNumber) === norm ? { ...item, ...patch } : item
    );
    persistRegistry(next, note);
  };

  const handleRemoveFromSite = (plate: string) => {
    if (isReadonly) return;
    handleUpdateItem(
      plate,
      {
        active: false,
        removedDate: removalDate || todayIso,
        removalReason: removalReason.trim() || 'Demobilized from site'
      },
      `Removed equipment ${plate} from site`
    );
    setRemovingPlate(null);
    setRemovalReason('');
  };

  const handleReactivate = (plate: string) => {
    if (isReadonly) return;
    const crossConflict = findActiveEquipmentConflictAcrossProjects(plate, allProjects, project.id);
    if (crossConflict) {
      setFormError(
        `Cannot re-activate "${normalizePlateNumber(plate)}": it is currently active on project "${crossConflict.projectName}" (${crossConflict.equipmentName}). Remove it from that site first.`
      );
      return;
    }
    handleUpdateItem(
      plate,
      { active: true, removedDate: undefined, removalReason: undefined },
      `Re-activated equipment ${plate} on site`
    );
    setFormError('');
    setPendingReactivate(null);
  };

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registry.filter(item => {
      if (statusFilter === 'ACTIVE' && !item.active) return false;
      if (statusFilter === 'REMOVED' && item.active) return false;
      if (!q) return true;
      return (
        item.plateNumber.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (item.typeCapacity || '').toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.plateNumber.localeCompare(b.plateNumber);
    });
  }, [registry, searchTerm, statusFilter]);

  const activeCount = useMemo(() => registry.filter(r => r.active).length, [registry]);
  const removedCount = registry.length - activeCount;

  const handleExportCsv = () => {
    const headers = ['Plate Number', 'Equipment Name', 'Equipment Type', 'Excavator Type', 'Roller Drum', 'Roller Tonnage (Ton)', 'Type / Capacity', 'Default Resources', 'Status', 'Mobilized Date', 'Removed Date', 'Removal Reason'];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(esc).join(','),
      ...registry.map(r => [
        r.plateNumber,
        r.name,
        r.equipmentType || inferStandardEquipmentType(r.name) || '',
        r.excavatorType || '',
        r.rollerDrumType || '',
        r.rollerTonnage ? String(r.rollerTonnage) : '',
        r.typeCapacity,
        r.defaultResources || '',
        r.active ? 'Active on Site' : 'Removed from Site',
        r.registeredDate,
        r.removedDate || '',
        r.removalReason || ''
      ].map(esc).join(','))
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Site_Equipment_Registry_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-855 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-blue-600" />
              Site Equipment Registry (Unique Plate No.)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Register each machine once with its unique <strong>Plate Number</strong> using names from the <strong>Equipment Mobilization</strong> table. Active registered counts automatically update <strong>Available On Site</strong> in Equipment Mobilization and stay selectable on <strong>Daily Activities</strong> until removed from site.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {activeCount} Active
            </span>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {removedCount} Removed
            </span>
            {registry.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl hover:bg-blue-100 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            )}
          </div>
        </div>

        {/* Register New Equipment Form */}
        {!isReadonly && (
          <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-slate-800/70 border border-blue-200/70 dark:border-slate-700 space-y-3">
            <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
              + Register New Equipment on Site
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Plate Number (Unique ID) *
                </label>
                <input
                  type="text"
                  value={plateInput}
                  onChange={e => {
                    setPlateInput(e.target.value.toUpperCase());
                    if (formError) setFormError('');
                    if (pendingReactivate) setPendingReactivate(null);
                  }}
                  placeholder="e.g. ET-3-45821"
                  className="w-full text-xs font-mono font-bold uppercase bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Equipment Name (From Mobilization Table) *
                </label>
                {mobilizationEquipmentNames.length === 0 ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-xl px-2.5 py-1.5">
                    <span>Add equipment rows in Equipment Mobilization first.</span>
                    {onGoToMobilization && (
                      <button
                        type="button"
                        onClick={onGoToMobilization}
                        className="font-bold underline shrink-0 cursor-pointer"
                      >
                        Go to Mobilization
                      </button>
                    )}
                  </div>
                ) : (
                  <select
                    value={nameInput}
                    onChange={e => {
                      const val = e.target.value;
                      setNameInput(val);
                      const inferred = inferStandardEquipmentType(val);
                      setEquipmentTypeInput(inferred);
                      if (inferred === 'Excavator' || isExcavatorName(val)) {
                        const lower = val.toLowerCase();
                        if (lower.includes('jackhammer') || lower.includes('jack hammer') || lower.includes('jack-hammer') || lower.includes('breaker') || lower.includes('hammer')) {
                          setExcavatorTypeInput('With Jackhammer');
                        } else if (/\b(chain|crawler|track|tracked)\b/.test(lower)) {
                          setExcavatorTypeInput('Chain');
                        } else if (/\b(wheel|wheeled|tire|tyre)\b/.test(lower)) {
                          setExcavatorTypeInput('Wheel');
                        } else {
                          setExcavatorTypeInput('');
                        }
                        setRollerDrumInput('');
                        setRollerTonInput('');
                      } else if (inferred === 'Roller' || isRollerName(val)) {
                        const lower = val.toLowerCase();
                        if (/\b(double|twin|tandem|2\s*drum)\b/.test(lower)) {
                          setRollerDrumInput('Double Drum');
                        } else if (/\b(single|1\s*drum)\b/.test(lower)) {
                          setRollerDrumInput('Single Drum');
                        } else {
                          setRollerDrumInput('');
                        }
                        const tonMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:tonnes?|tons?|t)\b/i);
                        setRollerTonInput(tonMatch ? tonMatch[1] : '');
                        setExcavatorTypeInput('');
                      } else {
                        setExcavatorTypeInput('');
                        setRollerDrumInput('');
                        setRollerTonInput('');
                      }
                      if (formError) setFormError('');
                    }}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                  >
                    <option value="">Select from Equipment Mobilization…</option>
                    {mobilizationEquipmentNames.map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Equipment Type *
                </label>
                <select
                  value={equipmentTypeInput}
                  onChange={e => {
                    const val = e.target.value;
                    setEquipmentTypeInput(val);
                    if (val !== 'Excavator') setExcavatorTypeInput('');
                    if (val !== 'Roller') {
                      setRollerDrumInput('');
                      setRollerTonInput('');
                    }
                    if (formError) setFormError('');
                  }}
                  className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                >
                  <option value="">Select Type…</option>
                  {STANDARD_EQUIPMENT_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Mobilized Date
                </label>
                <input
                  type="date"
                  value={mobilizedDate}
                  onChange={e => setMobilizedDate(e.target.value)}
                  className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleRegister}
                  disabled={mobilizationEquipmentNames.length === 0}
                  className="w-full h-[34px] px-3 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" /> Register
                </button>
              </div>
            </div>

            {(() => {
              const spell = checkEquipmentSpelling(nameInput);
              if (!spell.hasMistake) return null;
              return (
                <div className="flex flex-wrap items-center gap-2 text-xs bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded-xl px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Spelling mistake detected in &ldquo;{nameInput}&rdquo; — suggested correction: <strong>&ldquo;{spell.corrected}&rdquo;</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={() => handleFixMobilizationSpelling(nameInput, spell.corrected)}
                    className="px-2 py-0.5 text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer"
                  >
                    Fix Spelling
                  </button>
                </div>
              );
            })()}

            <datalist id="registry-roller-tonnage-options">
              {ROLLER_TONNAGE_OPTIONS.map(t => (
                <option key={t} value={t}>{t} Ton</option>
              ))}
            </datalist>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-blue-200/70 dark:border-slate-700">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Capacity / Specs (Optional)
                </label>
                <input
                  type="text"
                  value={capacityInput}
                  onChange={e => setCapacityInput(e.target.value)}
                  placeholder="20 Ton / 1.2 m³"
                  className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white"
                />
              </div>

              {(equipmentTypeInput === 'Excavator' || isExcavatorName(nameInput)) && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                    Excavator Type *
                  </label>
                  <select
                    value={excavatorTypeInput}
                    onChange={e => {
                      setExcavatorTypeInput(e.target.value as '' | 'Chain' | 'Wheel' | 'With Jackhammer');
                      if (formError) setFormError('');
                    }}
                    className="w-full text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="">Select Excavator Type…</option>
                    <option value="Chain">Chain Excavator</option>
                    <option value="Wheel">Wheel Excavator</option>
                    <option value="With Jackhammer">Excavator with Jackhammer</option>
                  </select>
                </div>
              )}

              {(equipmentTypeInput === 'Roller' || isRollerName(nameInput)) && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                      Roller Drum Type *
                    </label>
                    <select
                      value={rollerDrumInput}
                      onChange={e => {
                        setRollerDrumInput(e.target.value as '' | 'Single Drum' | 'Double Drum');
                        if (formError) setFormError('');
                      }}
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white font-semibold"
                    >
                      <option value="">Select Drum Type…</option>
                      <option value="Single Drum">Single Drum Roller</option>
                      <option value="Double Drum">Double Drum Roller</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-blue-800 dark:text-blue-300 mb-1">
                      Roller Weight (Ton) *
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      max="100"
                      step="0.5"
                      list="registry-roller-tonnage-options"
                      value={rollerTonInput}
                      onChange={e => {
                        setRollerTonInput(e.target.value);
                        if (formError) setFormError('');
                      }}
                      placeholder="e.g. 10"
                      className="w-full text-xs bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-2 outline-none focus:ring-2 focus:ring-blue-500/40 text-slate-900 dark:text-white font-mono font-semibold"
                    />
                  </div>
                </>
              )}
            </div>

            {formError && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
                {pendingReactivate && (
                  <button
                    type="button"
                    onClick={() => handleReactivate(pendingReactivate)}
                    className="px-2.5 py-1 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Re-activate {pendingReactivate}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search plate number, name, or capacity..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
            {(['ALL', 'ACTIVE', 'REMOVED'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {st === 'ALL' ? `All (${registry.length})` : st === 'ACTIVE' ? `Active (${activeCount})` : `Removed (${removedCount})`}
              </button>
            ))}
          </div>
        </div>

        {/* Registry Table */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded-2xl">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]">
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 w-36">Plate Number (ID)</th>
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 min-w-[160px]">Equipment Name</th>
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 min-w-[140px]">Type / Capacity</th>
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 min-w-[140px]">Default Crew / Notes</th>
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 text-center w-28">Mobilized</th>
                <th className="p-3 border-r border-slate-200 dark:border-slate-700 text-center w-36">Site Status</th>
                {!isReadonly && <th className="p-3 text-center w-36">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length > 0 ? filtered.map(item => {
                const isRemoving = removingPlate === item.plateNumber;
                return (
                  <tr key={item.plateNumber} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700">
                      <span className="inline-block font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600">
                        {item.plateNumber}
                      </span>
                    </td>
                    <td className="p-2 border-r border-slate-200 dark:border-slate-700">
                      {(() => {
                        const isMatched = mobilizationNameKeySet.has(normalizeEquipmentNameKey(item.name));
                        const matchedCanonical = mobilizationEquipmentNames.find(
                          n => normalizeEquipmentNameKey(n) === normalizeEquipmentNameKey(item.name)
                        );
                        return (
                          <div className="space-y-1">
                            <select
                              disabled={isReadonly || !item.active}
                              value={matchedCanonical || item.name}
                              onChange={e => {
                                const val = e.target.value;
                                const lower = val.toLowerCase();
                                const patch: Partial<SiteEquipmentRegistryItem> = { name: val };
                                if (isExcavatorName(val)) {
                                  patch.rollerDrumType = undefined;
                                  patch.rollerTonnage = undefined;
                                  if (!item.excavatorType) {
                                    if (lower.includes('jackhammer') || lower.includes('jack hammer') || lower.includes('jack-hammer') || lower.includes('breaker') || lower.includes('hammer')) {
                                      patch.excavatorType = 'With Jackhammer';
                                    } else if (/\b(chain|crawler|track|tracked)\b/.test(lower)) {
                                      patch.excavatorType = 'Chain';
                                    } else if (/\b(wheel|wheeled|tire|tyre)\b/.test(lower)) {
                                      patch.excavatorType = 'Wheel';
                                    }
                                  }
                                } else if (isRollerName(val)) {
                                  patch.excavatorType = undefined;
                                  if (!item.rollerDrumType) {
                                    if (/\b(double|twin|tandem|2\s*drum)\b/.test(lower)) {
                                      patch.rollerDrumType = 'Double Drum';
                                    } else if (/\b(single|1\s*drum)\b/.test(lower)) {
                                      patch.rollerDrumType = 'Single Drum';
                                    }
                                  }
                                  if (!item.rollerTonnage) {
                                    const tonMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:tonnes?|tons?|t)\b/i);
                                    if (tonMatch) patch.rollerTonnage = parseFloat(tonMatch[1]);
                                  }
                                } else {
                                  patch.excavatorType = undefined;
                                  patch.rollerDrumType = undefined;
                                  patch.rollerTonnage = undefined;
                                }
                                handleUpdateItem(item.plateNumber, patch, `Updated name for ${item.plateNumber}`);
                              }}
                              className={`w-full bg-transparent px-1.5 py-1 rounded outline-none focus:bg-white dark:focus:bg-slate-900 font-semibold disabled:opacity-70 ${
                                isMatched ? 'text-slate-800 dark:text-slate-100' : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {!isMatched && (
                                <option value={item.name}>{item.name} (not in mobilization table)</option>
                              )}
                              {mobilizationEquipmentNames.map(name => (
                                <option key={name} value={name}>{name}</option>
                              ))}
                            </select>

                            <select
                              disabled={isReadonly || !item.active}
                              value={item.equipmentType || inferStandardEquipmentType(item.name) || ''}
                              onChange={e => {
                                const nextType = e.target.value;
                                const patch: Partial<SiteEquipmentRegistryItem> = {
                                  equipmentType: nextType || undefined
                                };
                                if (nextType !== 'Excavator') patch.excavatorType = undefined;
                                if (nextType !== 'Roller') {
                                  patch.rollerDrumType = undefined;
                                  patch.rollerTonnage = undefined;
                                }
                                handleUpdateItem(item.plateNumber, patch, `Updated equipment type for ${item.plateNumber}`);
                              }}
                              className="w-full text-[10px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg px-1.5 py-1 outline-none disabled:opacity-70"
                            >
                              <option value="">Equipment Type…</option>
                              {STANDARD_EQUIPMENT_TYPES.map(t => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>

                            {!isReadonly && (() => {
                              const spell = checkEquipmentSpelling(item.name);
                              if (!spell.hasMistake) return null;
                              return (
                                <div className="flex flex-wrap items-center gap-1 text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded px-1.5 py-0.5">
                                  <span>Spelling: <strong>{spell.corrected}</strong></span>
                                  <button
                                    type="button"
                                    onClick={() => handleFixMobilizationSpelling(item.name, spell.corrected)}
                                    className="font-bold underline cursor-pointer"
                                  >
                                    Fix
                                  </button>
                                </div>
                              );
                            })()}

                            {(item.equipmentType === 'Excavator' || isExcavatorName(item.name)) && (
                              <select
                                disabled={isReadonly || !item.active}
                                value={item.excavatorType || ''}
                                onChange={e =>
                                  handleUpdateItem(
                                    item.plateNumber,
                                    {
                                      excavatorType: (e.target.value || undefined) as SiteEquipmentRegistryItem['excavatorType']
                                    },
                                    `Updated excavator type for ${item.plateNumber}`
                                  )
                                }
                                className="w-full text-[10px] font-semibold bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 rounded-lg px-1.5 py-1 outline-none disabled:opacity-70"
                              >
                                <option value="">Select type…</option>
                                <option value="Chain">Chain Excavator</option>
                                <option value="Wheel">Wheel Excavator</option>
                                <option value="With Jackhammer">With Jackhammer</option>
                              </select>
                            )}

                            {(item.equipmentType === 'Roller' || isRollerName(item.name)) && (
                              <div className="flex items-center gap-1">
                                <select
                                  disabled={isReadonly || !item.active}
                                  value={item.rollerDrumType || ''}
                                  onChange={e =>
                                    handleUpdateItem(
                                      item.plateNumber,
                                      {
                                        rollerDrumType: (e.target.value || undefined) as SiteEquipmentRegistryItem['rollerDrumType']
                                      },
                                      `Updated roller drum type for ${item.plateNumber}`
                                    )
                                  }
                                  className="flex-1 min-w-[96px] text-[10px] font-semibold bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 rounded-lg px-1.5 py-1 outline-none disabled:opacity-70"
                                >
                                  <option value="">Drum…</option>
                                  <option value="Single Drum">Single Drum</option>
                                  <option value="Double Drum">Double Drum</option>
                                </select>
                                <input
                                  type="number"
                                  min="0.5"
                                  max="100"
                                  step="0.5"
                                  list="registry-roller-tonnage-options"
                                  disabled={isReadonly || !item.active}
                                  value={item.rollerTonnage ?? ''}
                                  onChange={e => {
                                    const parsed = e.target.value ? parseFloat(e.target.value) : undefined;
                                    handleUpdateItem(
                                      item.plateNumber,
                                      { rollerTonnage: parsed && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined },
                                      `Updated roller tonnage for ${item.plateNumber}`
                                    );
                                  }}
                                  placeholder="Ton"
                                  title="Roller weight in Ton"
                                  className="w-16 text-[10px] font-mono font-semibold bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 rounded-lg px-1.5 py-1 outline-none disabled:opacity-70"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="p-2 border-r border-slate-200 dark:border-slate-700">
                      <input
                        disabled={isReadonly || !item.active}
                        value={item.typeCapacity}
                        onChange={e => handleUpdateItem(item.plateNumber, { typeCapacity: e.target.value }, `Updated capacity for ${item.plateNumber}`)}
                        placeholder="Capacity / Spec"
                        className="w-full bg-transparent px-1.5 py-1 rounded outline-none focus:bg-white dark:focus:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-70"
                      />
                    </td>
                    <td className="p-2 border-r border-slate-200 dark:border-slate-700">
                      <input
                        disabled={isReadonly || !item.active}
                        value={item.defaultResources || ''}
                        onChange={e => handleUpdateItem(item.plateNumber, { defaultResources: e.target.value }, `Updated default crew/notes for ${item.plateNumber}`)}
                        placeholder="Operator / Crew..."
                        className="w-full bg-transparent px-1.5 py-1 rounded outline-none focus:bg-white dark:focus:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-70"
                      />
                    </td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-center font-mono text-slate-600 dark:text-slate-300">
                      {item.registeredDate || '-'}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-center">
                      {item.active ? (
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          Active on Site
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-300 dark:border-slate-600">
                            Removed {item.removedDate || ''}
                          </span>
                          {item.removalReason && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[130px] mx-auto" title={item.removalReason}>
                              {item.removalReason}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    {!isReadonly && (
                      <td className="p-2 text-center">
                        {item.active ? (
                          isRemoving ? (
                            <div className="space-y-1 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg p-1.5">
                              <input
                                type="date"
                                value={removalDate}
                                onChange={e => setRemovalDate(e.target.value)}
                                className="w-full text-[10px] bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 rounded px-1 py-0.5"
                              />
                              <input
                                type="text"
                                value={removalReason}
                                onChange={e => setRemovalReason(e.target.value)}
                                placeholder="Reason (opt.)"
                                className="w-full text-[10px] bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 rounded px-1 py-0.5"
                              />
                              <div className="flex justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFromSite(item.plateNumber)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRemovingPlate(null)}
                                  className="px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRemovingPlate(item.plateNumber);
                                setRemovalDate(todayIso);
                                setRemovalReason('');
                              }}
                              className="px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              title="Remove equipment from site (preserves past monthly records)"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReactivate(item.plateNumber)}
                            className="px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg inline-flex items-center gap-1 hover:bg-emerald-100 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> Re-activate
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={isReadonly ? 6 : 7} className="p-8 text-center text-slate-400 italic">
                    No equipment registered yet. Use the form above to add machines by their unique <strong>Plate Number</strong>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
