import React, { useState, useRef, useMemo, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Plus,
  Trash2,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  X,
  SlidersHorizontal,
  Layers,
  Network,
  Table as TableIcon,
  ChevronRight,
  ChevronDown,
  Search,
  Filter,
  FileSpreadsheet,
  FileDown,
  CalendarRange,
  ArrowDownWideNarrow
} from 'lucide-react';
import { Project, WorkProgramActivity } from '../types';
import { defaultWorkProgram } from '../data/defaultProject';
import CPMChart from './CPMChart';
import {
  parseWorkProgramFile,
  calculateCPM,
  parseAnyDate,
  resolveScheduleStartDate,
  getPredecessorLinks,
  addCalendarDays,
  diffCalendarDays,
  formatScheduleDate,
  findScheduleCycles,
  sortActivitiesBySequence,
  ParseResult
} from '../lib/mppParser';
import { extractFileForMapping, RawFilePreview, ColumnMappingConfig } from '../lib/columnMapper';
import { ColumnMappingModal } from './ColumnMappingModal';
import { generateCpmPdfReport } from '../lib/cpmPdfGenerator';

interface UploadedScheduleMeta {
  fileName: string;
  fileSize: number;
  formatLabel: string;
  uploadTime: string;
  fileType: 'mpp' | 'xml' | 'mpx' | 'csv' | 'sample';
}

interface WorkProgramViewProps {
  project: Project;
  currentUser?: any;
  onUpdateActivities: (activities: WorkProgramActivity[]) => void;
}

type WorkspaceTab = 'gantt' | 'network' | 'table';

function generateNextActivityId(existing: WorkProgramActivity[]): string {
  const used = new Set(existing.map(a => (a.id || '').trim().toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const candidate = String.fromCharCode(65 + i);
    if (!used.has(candidate)) return candidate;
  }
  let n = existing.length + 1;
  while (used.has(`T${n}`)) n++;
  return `T${n}`;
}

interface BufferedTextInputProps {
  value: string;
  onCommit: (nextValue: string) => boolean | void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
}

function BufferedTextInput({ value, onCommit, ariaLabel, placeholder, className }: BufferedTextInputProps) {
  const [draft, setDraft] = useState(value);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) setDraft(value);
  }, [value]);

  const commit = () => {
    if (draft === value) return;
    const accepted = onCommit(draft);
    if (accepted === false) setDraft(value);
  };

  return (
    <input
      type="text"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        isFocusedRef.current = true;
        setDraft(value);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        isFocusedRef.current = false;
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          isFocusedRef.current = false;
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

interface BufferedNumberInputProps {
  value: number;
  onCommit: (nextValue: number) => void;
  ariaLabel: string;
  min?: number;
  className?: string;
}

function BufferedNumberInput({ value, onCommit, ariaLabel, min = 0, className }: BufferedNumberInputProps) {
  const [draft, setDraft] = useState(String(value));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) setDraft(String(value));
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    const parsed = parseInt(trimmed, 10);
    const nextVal = trimmed === '' || isNaN(parsed) ? value : Math.max(min, parsed);
    setDraft(String(nextVal));
    if (nextVal !== value) onCommit(nextVal);
  };

  return (
    <input
      type="number"
      min={min}
      value={draft}
      aria-label={ariaLabel}
      onFocus={() => {
        isFocusedRef.current = true;
        setDraft(String(value));
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        isFocusedRef.current = false;
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          isFocusedRef.current = false;
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

export default function WorkProgramView({ project, currentUser, onUpdateActivities }: WorkProgramViewProps) {
  const isAuthorizedAuditAdmin =
    currentUser?.role === 'master_admin' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === 'directorate_admin' ||
    currentUser?.role === 'cpm_admin';

  const rawActivities = project.workProgram || [];
  // Single canonical CPM-resolved array shared by KPIs, Activity Table, link rows, exports, and Gantt Chart
  const activities = useMemo(
    () => calculateCPM(rawActivities, project.startDate),
    [rawActivities, project.startDate]
  );
  const anchorDate = useMemo(
    () => resolveScheduleStartDate(activities, project.startDate),
    [activities, project.startDate]
  );
  const cycleIds = useMemo(() => findScheduleCycles(activities), [activities]);

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('gantt');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCriticalOnly, setFilterCriticalOnly] = useState(false);
  const [expandedPredRowIds, setExpandedPredRowIds] = useState<Set<string>>(new Set());
  const [highlightedActivityId, setHighlightedActivityId] = useState<string | null>(null);

  const [isImportOpen, setIsImportOpen] = useState(activities.length === 0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [mappingPreviewData, setMappingPreviewData] = useState<RawFilePreview | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isChartHighlighted, setIsChartHighlighted] = useState(false);
  const [activeUploadedFile, setActiveUploadedFile] = useState<UploadedScheduleMeta | null>(null);
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
    details?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const scrollTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const scheduleRowFocus = (activityId: string, durationMs: number) => {
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    setHighlightedActivityId(activityId);
    scrollTimerRef.current = window.setTimeout(() => {
      rowRefs.current[activityId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedActivityId(null);
    }, durationMs);
  };

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  // Reset transient view/import state cleanly when switching active projects
  useEffect(() => {
    setSelectedFile(null);
    setActiveUploadedFile(null);
    setImportStatus(null);
    setSearchQuery('');
    setFilterCriticalOnly(false);
    setExpandedPredRowIds(new Set());
    setHighlightedActivityId(null);
    setMappingPreviewData(null);
    setShowDeleteConfirm(false);
    setIsImportOpen((project.workProgram || []).length === 0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [project.id]);

  // Duplicate IDs & dangling/missing predecessor references for Table diagnostics
  const { duplicateIds, missingPredRefs } = useMemo(() => {
    const counts = new Map<string, number>();
    const idSet = new Set<string>();
    activities.forEach(a => {
      if (a.id) {
        counts.set(a.id, (counts.get(a.id) || 0) + 1);
        idSet.add(a.id);
      }
    });
    const dupes = Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([id]) => id);
    const missing: Array<{ activityId: string; missingPredId: string }> = [];
    activities.forEach(a => {
      getPredecessorLinks(a).forEach(link => {
        if (!idSet.has(link.id)) {
          missing.push({ activityId: a.id, missingPredId: link.id });
        }
      });
    });
    return { duplicateIds: dupes, missingPredRefs: missing };
  }, [activities]);

  // Close delete modal on Escape key
  useEffect(() => {
    if (!showDeleteConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDeleteConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDeleteConfirm]);

  // Unified schedule metrics (single source of truth matching Gantt Chart 1:1)
  const scheduleStats = useMemo(() => {
    let maxEft = 0;
    let criticalCount = 0;
    let milestoneCount = 0;
    let nearCriticalCount = 0;

    activities.forEach(a => {
      if ((a.eft || 0) > maxEft) maxEft = a.eft || 0;
      if (a.critical) criticalCount++;
      else if (a.float !== undefined && a.float > 0 && a.float < 15) nearCriticalCount++;
      if ((a.duration || 0) === 0) milestoneCount++;
    });

    const effectiveEnd = addCalendarDays(anchorDate, maxEft);

    return {
      taskCount: activities.length,
      criticalCount,
      nearCriticalCount,
      milestoneCount,
      criticalPct: activities.length > 0 ? Math.round((criticalCount / activities.length) * 100) : 0,
      totalDuration: maxEft,
      startDateStr: formatScheduleDate(anchorDate),
      endDateStr: formatScheduleDate(effectiveEnd)
    };
  }, [activities, anchorDate]);

  // Filtered activity indices for the unified Activity Table
  const filteredActivityEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (filterCriticalOnly && !item.critical) return false;
        if (!q) return true;
        return (
          (item.id || '').toLowerCase().includes(q) ||
          (item.name || '').toLowerCase().includes(q) ||
          (item.predecessors || '').toLowerCase().includes(q) ||
          (item.start || '').toLowerCase().includes(q) ||
          (item.finish || '').toLowerCase().includes(q)
        );
      });
  }, [activities, searchQuery, filterCriticalOnly]);

  const activitiesWithPreds = useMemo(
    () =>
      activities
        .filter(a => Boolean(a.predecessors && a.predecessors.split(',').some(s => s.trim())))
        .map(a => a.id),
    [activities]
  );

  const allPredsExpanded =
    activitiesWithPreds.length > 0 && activitiesWithPreds.every(id => expandedPredRowIds.has(id));

  // Pure non-mutating CPM recalculation — always commits strictly linked start/finish dates
  const recalculateAndCommit = (acts: WorkProgramActivity[]): WorkProgramActivity[] => {
    if (!acts || acts.length === 0) {
      onUpdateActivities([]);
      return [];
    }
    const calculated = calculateCPM(acts, project.startDate);
    onUpdateActivities(calculated);
    return calculated;
  };

  // Timezone-safe date input conversions
  const toInputDate = (dateStr?: string): string => {
    if (!dateStr) return '';
    const d = parseAnyDate(dateStr);
    if (!d || isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const fromInputDate = (inputVal: string): string => {
    if (!inputVal) return '';
    const parts = inputVal.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return '';
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return formatScheduleDate(d);
  };

  const syncPrimaryLinkFields = (item: WorkProgramActivity) => {
    const preds = item.predecessors
      ? item.predecessors.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    const firstPred = preds[0];
    if (!firstPred) {
      item.depType = 'FS';
      item.lag = 0;
      return;
    }
    const detail = item.predDetails?.[firstPred];
    if (detail) {
      item.depType = detail.depType || 'FS';
      item.lag = Math.max(0, Math.round(Number(detail.lag) || 0));
    }
  };

  const handleRenameActivityId = (idx: number, rawNewId: string): boolean => {
    const oldId = rawActivities[idx]?.id;
    const trimmedNewId = rawNewId.trim();
    if (!trimmedNewId) {
      setImportStatus({ type: 'error', message: 'Activity ID cannot be empty.' });
      return false;
    }
    if (trimmedNewId === oldId) return true;
    const conflict = rawActivities.some((a, i) => i !== idx && (a.id || '').trim() === trimmedNewId);
    if (conflict) {
      setImportStatus({
        type: 'error',
        message: `Activity ID "${trimmedNewId}" already exists.`,
        details: 'Choose a unique identifier so predecessor links remain unambiguous.'
      });
      return false;
    }
    handleFieldChange(idx, 'id', trimmedNewId);
    return true;
  };

  const handleFieldChange = (idx: number, field: keyof WorkProgramActivity, value: any) => {
    const oldId = rawActivities[idx]?.id;
    const newTrimmedId = field === 'id' ? String(value).trim() : oldId;

    const updated = rawActivities.map((a, i) => {
      if (i !== idx) {
        // Keep downstream predecessor references synchronized when an activity ID is renamed
        if (field === 'id' && oldId && newTrimmedId && oldId !== newTrimmedId) {
          const predTokens = a.predecessors
            ? a.predecessors.split(',').map(s => s.trim()).filter(Boolean)
            : [];
          if (predTokens.includes(oldId)) {
            const renamedPreds = predTokens.map(pid => (pid === oldId ? newTrimmedId : pid));
            const nextDetails = { ...(a.predDetails || {}) };
            if (nextDetails[oldId] !== undefined) {
              nextDetails[newTrimmedId] = nextDetails[oldId];
              delete nextDetails[oldId];
            }
            return { ...a, predecessors: renamedPreds.join(', '), predDetails: nextDetails };
          }
        }
        return a;
      }

      const item: WorkProgramActivity = { ...a };
      if (field === 'id') {
        item.id = newTrimmedId || String(value);
      } else if (field === 'start') {
        // Treat edited start date as Start-No-Earlier-Than constraint; CPM enforces link order & updates finish
        item.start = value;
        item.manualStart = true;
        item.manualFinish = false;
      } else if (field === 'finish') {
        // Derive duration from (finish - current EST) so CPM updates EFT and downstream chain consistently
        const newDate = parseAnyDate(value);
        if (newDate && !isNaN(newDate.getTime())) {
          const finishOffset = diffCalendarDays(newDate, anchorDate);
          const currentEst = activities[idx]?.est ?? 0;
          item.duration = Math.max(0, finishOffset - currentEst);
        }
        item.manualFinish = false;
      } else if (field === 'duration') {
        const parsed = parseInt(value, 10);
        item.duration = isNaN(parsed) ? 0 : Math.max(0, parsed);
        item.manualFinish = false;
      } else if (field === 'predecessors') {
        item.predecessors = String(value);
        item.manualStart = false;
        item.manualFinish = false;
        const validSet = new Set(
          item.predecessors.split(',').map(s => s.trim()).filter(Boolean)
        );
        const nextDetails: Record<string, { lag: number; depType: 'FS' | 'SS' | 'FF' | 'SF' }> = {};
        if (item.predDetails) {
          Object.entries(item.predDetails).forEach(([pid, detail]) => {
            if (validSet.has(pid)) nextDetails[pid] = detail;
          });
        }
        item.predDetails = nextDetails;
        syncPrimaryLinkFields(item);
      } else if (field === 'depType') {
        item.depType = value;
        item.manualStart = false;
        item.manualFinish = false;
        const firstPred = item.predecessors
          ? item.predecessors.split(',').map(s => s.trim()).filter(Boolean)[0]
          : undefined;
        if (firstPred) {
          const nextDetails = { ...(item.predDetails || {}) };
          nextDetails[firstPred] = {
            depType: value,
            lag: nextDetails[firstPred]?.lag ?? (item.lag || 0)
          };
          item.predDetails = nextDetails;
        }
      } else if (field === 'lag') {
        const parsed = parseInt(value, 10);
        const cleanLag = isNaN(parsed) ? 0 : Math.max(0, parsed);
        item.lag = cleanLag;
        item.manualStart = false;
        item.manualFinish = false;
        const firstPred = item.predecessors
          ? item.predecessors.split(',').map(s => s.trim()).filter(Boolean)[0]
          : undefined;
        if (firstPred) {
          const nextDetails = { ...(item.predDetails || {}) };
          nextDetails[firstPred] = {
            depType: nextDetails[firstPred]?.depType ?? (item.depType || 'FS'),
            lag: cleanLag
          };
          item.predDetails = nextDetails;
        }
      } else {
        (item as any)[field] = value;
      }
      return item;
    });

    if (field === 'id' && oldId && newTrimmedId && oldId !== newTrimmedId) {
      setExpandedPredRowIds(prev => {
        if (!prev.has(oldId)) return prev;
        const next = new Set(prev);
        next.delete(oldId);
        next.add(newTrimmedId);
        return next;
      });
    }

    recalculateAndCommit(updated);
  };

  const handlePredDetailChange = (
    activityIdx: number,
    predId: string,
    field: 'depType' | 'lag',
    value: any
  ) => {
    const updated = rawActivities.map((a, i) => {
      if (i !== activityIdx) return a;
      const item: WorkProgramActivity = { ...a, manualStart: false, manualFinish: false };
      const preds = item.predecessors
        ? item.predecessors.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const details = { ...(item.predDetails || {}) };
      if (!details[predId]) {
        details[predId] = {
          lag: predId === preds[0] ? (item.lag || 0) : 0,
          depType: predId === preds[0] ? (item.depType || 'FS') : 'FS'
        };
      }
      if (field === 'lag') {
        const l = parseInt(value, 10);
        details[predId] = { ...details[predId], lag: isNaN(l) ? 0 : Math.max(0, l) };
      } else {
        details[predId] = { ...details[predId], depType: value };
      }
      item.predDetails = details;
      if (predId === preds[0]) {
        item.depType = details[predId].depType;
        item.lag = details[predId].lag;
      }
      return item;
    });
    recalculateAndCommit(updated);
  };

  const handleRemovePredecessor = (activityIdx: number, predId: string) => {
    const updated = rawActivities.map((a, i) => {
      if (i !== activityIdx) return a;
      const preds = a.predecessors
        ? a.predecessors.split(',').map(s => s.trim()).filter(p => p && p !== predId)
        : [];
      const details = { ...(a.predDetails || {}) };
      delete details[predId];
      const next: WorkProgramActivity = {
        ...a,
        manualStart: false,
        manualFinish: false,
        predecessors: preds.join(', '),
        predDetails: details
      };
      syncPrimaryLinkFields(next);
      return next;
    });
    recalculateAndCommit(updated);
  };

  const handleAlignSequence = () => {
    if (rawActivities.length === 0) return;
    const sorted = sortActivitiesBySequence(rawActivities, project.startDate);
    onUpdateActivities(sorted);
  };

  const togglePredRow = (activityId: string) => {
    setExpandedPredRowIds(prev => {
      const next = new Set(prev);
      if (next.has(activityId)) next.delete(activityId);
      else next.add(activityId);
      return next;
    });
  };

  const toggleAllPredRows = () => {
    if (allPredsExpanded) {
      setExpandedPredRowIds(new Set());
    } else {
      setExpandedPredRowIds(new Set(activitiesWithPreds));
    }
  };

  const handleSelectActivityFromChart = (activityId: string) => {
    setWorkspaceTab('table');
    scheduleRowFocus(activityId, 2200);
  };

  const handleAddNewActivity = () => {
    const newId = generateNextActivityId(activities);
    const newAct: WorkProgramActivity = {
      id: newId,
      name: 'New Site Activity',
      duration: 10,
      predecessors: activities.length > 0 ? activities[activities.length - 1].id : '',
      lag: 0,
      depType: 'FS'
    };
    recalculateAndCommit([...activities, newAct]);
    setWorkspaceTab('table');
    scheduleRowFocus(newId, 2000);
  };

  const handleDeleteActivity = (idx: number) => {
    const deletedId = rawActivities[idx]?.id;
    const updated = rawActivities
      .filter((_, i) => i !== idx)
      .map(a => {
        if (!deletedId || !a.predecessors) return a;
        const preds = a.predecessors.split(',').map(s => s.trim()).filter(Boolean);
        if (!preds.includes(deletedId)) return a;
        const remaining = preds.filter(p => p !== deletedId);
        const details = { ...(a.predDetails || {}) };
        delete details[deletedId];
        const next: WorkProgramActivity = {
          ...a,
          manualStart: false,
          manualFinish: false,
          predecessors: remaining.join(', '),
          predDetails: details
        };
        syncPrimaryLinkFields(next);
        return next;
      });
    recalculateAndCommit(updated);
  };

  const preloadSample = () => {
    const samples = defaultWorkProgram();
    recalculateAndCommit(samples);
    setActiveUploadedFile({
      fileName: 'ERA Standard Highway Work Program.mpp',
      fileSize: 38400,
      formatLabel: 'Sample Highway Schedule',
      uploadTime: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      fileType: 'sample'
    });
    setIsImportOpen(false);
    setWorkspaceTab('gantt');
    setImportStatus({
      type: 'success',
      message: 'Sample CPM schedule loaded.',
      details: `${samples.length} standard highway activities added.`
    });
  };

  const handleFileSelection = (file: File | null) => {
    setSelectedFile(file);
    setImportStatus(null);
    if (file) setIsImportOpen(true);
  };

  const handleClearStagedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setImportStatus(null);
  };

  const handleDeleteSchedule = () => {
    setActiveUploadedFile(null);
    setSelectedFile(null);
    setExpandedPredRowIds(new Set());
    if (fileInputRef.current) fileInputRef.current.value = '';
    onUpdateActivities([]);
    setShowDeleteConfirm(false);
    setIsImportOpen(true);
    setImportStatus({
      type: 'warning',
      message: 'Schedule cleared.',
      details: 'Upload a new .mpp, .xml, or .csv file, load the sample schedule, or add activities manually.'
    });
  };

  const focusChartAfterImport = () => {
    setIsImportOpen(false);
    setWorkspaceTab('gantt');
    setIsChartHighlighted(true);
    setTimeout(() => workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 150);
    setTimeout(() => setIsChartHighlighted(false), 1800);
  };

  const handleOpenColumnMapper = async (fileToMap?: File | null) => {
    const file = fileToMap || selectedFile;
    if (!file) {
      setIsImportOpen(true);
      fileInputRef.current?.click();
      return;
    }

    setIsParsing(true);
    try {
      const preview = await extractFileForMapping(file);
      setMappingPreviewData(preview);
    } catch (err: any) {
      setImportStatus({
        type: 'error',
        message: 'Could not read column headers from file.',
        details: err?.message || 'Ensure the file contains readable tabular schedule data.'
      });
    } finally {
      setIsParsing(false);
    }
  };

  const handleApplyColumnMapping = (mappedActivities: WorkProgramActivity[], _mapping: ColumnMappingConfig) => {
    if (!mappedActivities || mappedActivities.length === 0) {
      setImportStatus({
        type: 'error',
        message: 'No activities were generated with the selected column mapping.'
      });
      return;
    }

    const calculated = calculateCPM(mappedActivities, project.startDate);
    onUpdateActivities(calculated);

    const fileName = mappingPreviewData?.fileName || selectedFile?.name || 'Mapped_Schedule.csv';
    const fileSize = mappingPreviewData?.fileSize || selectedFile?.size || 0;
    const rawType = mappingPreviewData?.fileType || 'csv';

    setActiveUploadedFile({
      fileName,
      fileSize,
      formatLabel: mappingPreviewData?.formatLabel || 'Custom Mapped CSV',
      uploadTime: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      fileType: rawType === 'mpp' || rawType === 'xml' || rawType === 'mpx' ? rawType : 'csv'
    });

    setMappingPreviewData(null);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setImportStatus({
      type: 'success',
      message: `Imported "${fileName}" with custom column mapping.`,
      details: `${calculated.length} activities calculated and synchronized.`
    });
    focusChartAfterImport();
  };

  const handleImportFile = async () => {
    if (!selectedFile) return;
    setIsParsing(true);
    setImportStatus(null);

    try {
      const result: ParseResult = await parseWorkProgramFile(selectedFile);
      if (!result.activities || result.activities.length === 0) {
        setImportStatus({
          type: 'error',
          message: `No activities found in "${selectedFile.name}".`,
          details: 'Verify the file is a valid .mpp, .xml, or .csv schedule or use Map Columns to assign fields manually.'
        });
        return;
      }

      const calculated = calculateCPM(result.activities, project.startDate);
      onUpdateActivities(calculated);

      const lower = selectedFile.name.toLowerCase();
      const fileType: UploadedScheduleMeta['fileType'] = lower.endsWith('.mpp')
        ? 'mpp'
        : lower.endsWith('.xml')
          ? 'xml'
          : lower.endsWith('.mpx')
            ? 'mpx'
            : 'csv';

      setActiveUploadedFile({
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        formatLabel: result.formatLabel,
        uploadTime: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        fileType
      });

      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      setImportStatus({
        type: 'success',
        message: `Imported "${selectedFile.name}".`,
        details: `${calculated.length} activities parsed (${result.formatLabel}).`
      });
      focusChartAfterImport();
    } catch (err: any) {
      setImportStatus({
        type: 'error',
        message: 'Failed to process schedule file.',
        details: err?.message || 'An unexpected error occurred while reading the file.'
      });
    } finally {
      setIsParsing(false);
    }
  };

  // Single unified 14-column Blob CSV export (handles #, &, %, and large schedules safely)
  const handleExportCsv = () => {
    if (activities.length === 0) return;
    const headers = [
      'Activity ID',
      'Activity Description',
      'Duration (Days)',
      'Predecessors',
      'Sequence Type',
      'Lag (Days)',
      'Start Date',
      'Finish Date',
      'Early Start (Day)',
      'Early Finish (Day)',
      'Late Start (Day)',
      'Late Finish (Day)',
      'Total Float (Days)',
      'Critical Path'
    ];
    const rows = activities.map(a => [
      `"${(a.id || '').replace(/"/g, '""')}"`,
      `"${(a.name || '').replace(/"/g, '""')}"`,
      a.duration || 0,
      `"${(a.predecessors || '').replace(/"/g, '""')}"`,
      `"${a.depType || 'FS'}"`,
      a.lag || 0,
      `"${a.start || ''}"`,
      `"${a.finish || ''}"`,
      a.est ?? 0,
      a.eft ?? 0,
      a.lst ?? 0,
      a.lft ?? 0,
      a.float ?? 0,
      a.critical ? 'Yes' : 'No'
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(project.name || 'Project').replace(/[^a-zA-Z0-9_-]+/g, '_')}_CPM_Schedule.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="work-program-scroll-scope space-y-5">
      {/* SINGLE UNIFIED PAGE HEADER */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Work Program &amp; Critical Path (CPM)
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {activities.length > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <CalendarRange className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    {scheduleStats.startDateStr} → {scheduleStats.endDateStr}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeUploadedFile ? activeUploadedFile.fileName : 'Manual / saved schedule'}
                  </span>
                </>
              ) : (
                <span>Manage activity sequences, dependencies (FS, SS, FF, SF), lag, and critical paths.</span>
              )}
            </div>
          </div>

          {/* Clean single-line action bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsImportOpen(prev => !prev)}
              aria-expanded={isImportOpen}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import File
            </button>

            {activities.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export CSV
                </button>

                {isAuthorizedAuditAdmin && (
                  <button
                    type="button"
                    onClick={() => generateCpmPdfReport(project, activities)}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    Export PDF
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  aria-label="Clear schedule"
                  title="Clear schedule"
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleAddNewActivity}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Activity
            </button>
          </div>
        </div>

        {/* SINGLE HAIRLINE-DIVIDED 4-COLUMN SUMMARY STRIP (Zero Duplicate KPI Cards) */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-y-4 gap-x-0 divide-x-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="lg:pr-5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              Total Duration
            </span>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {scheduleStats.totalDuration}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5 font-sans">days</span>
            </div>
          </div>

          <div className="lg:px-5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              Critical Path Tasks
            </span>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
              {scheduleStats.criticalCount}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5 font-sans">
                {scheduleStats.criticalPct}% of schedule
              </span>
            </div>
          </div>

          <div className="lg:px-5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              Near-Critical (&lt;15d float)
            </span>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
              {scheduleStats.nearCriticalCount}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5 font-sans">tasks</span>
            </div>
          </div>

          <div className="lg:pl-5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              Total Activities
            </span>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {scheduleStats.taskCount}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5 font-sans">
                {scheduleStats.milestoneCount} {scheduleStats.milestoneCount === 1 ? 'milestone' : 'milestones'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* COLLAPSIBLE IMPORT PANEL */}
      <AnimatePresence initial={false}>
        {isImportOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelection(file);
              }}
              className={`bg-white dark:bg-slate-900 border rounded-xl p-5 space-y-4 transition-colors ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Import Schedule File
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Drop or select an MS Project (.mpp), XML (.xml), MPX (.mpx), or CSV/TSV file. Custom column headers can be mapped before importing.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".mpp,.xml,.mpx,.csv,.tsv,.txt"
                    onChange={(e) => handleFileSelection(e.target.files?.[0] || null)}
                    aria-label="Choose schedule file to import"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Choose File
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenColumnMapper()}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    Map Columns
                  </button>
                  <button
                    type="button"
                    onClick={preloadSample}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    Load Sample
                  </button>
                  {activities.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsImportOpen(false)}
                      aria-label="Close import panel"
                      className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {selectedFile && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[11px] font-semibold uppercase text-slate-700 dark:text-slate-200 shrink-0">
                      {selectedFile.name.split('.').pop() || 'FILE'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {selectedFile.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {(selectedFile.size / 1024).toFixed(1)} KB · Ready to import
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={handleClearStagedFile}
                      disabled={isParsing}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenColumnMapper(selectedFile)}
                      disabled={isParsing}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      Map Columns
                    </button>
                    <button
                      type="button"
                      onClick={handleImportFile}
                      disabled={isParsing}
                      className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white rounded-lg inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      {isParsing ? 'Parsing...' : 'Import Now'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* INLINE STATUS FEEDBACK */}
      {importStatus && (
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-xl border flex items-start gap-2.5 text-xs ${
            importStatus.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : importStatus.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          {importStatus.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : importStatus.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          )}
          <div className="flex-1">
            <span className="font-semibold">{importStatus.message}</span>
            {importStatus.details && <span className="ml-1.5 opacity-85">{importStatus.details}</span>}
          </div>
          <button
            type="button"
            onClick={() => setImportStatus(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* UNIFIED WORKSPACE: Gantt | Network | Activity Table (No Duplicate Tables) */}
      <div
        ref={workspaceRef}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        {/* Tab Bar */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 overflow-x-auto">
          <div
            role="tablist"
            aria-label="Work program view"
            className="flex items-center gap-1 min-w-max"
          >
            {[
              { id: 'gantt' as const, label: 'Gantt Timeline', icon: Layers },
              { id: 'network' as const, label: 'Network Diagram', icon: Network },
              { id: 'table' as const, label: `Activity Table (${activities.length})`, icon: TableIcon }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = workspaceTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setWorkspaceTab(tab.id)}
                  className={`px-3.5 py-2.5 text-xs font-medium border-b-2 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                    isActive
                      ? 'border-blue-600 text-blue-700 dark:text-blue-400 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5">
          {(workspaceTab === 'gantt' || workspaceTab === 'network') && (
            <CPMChart
              project={project}
              activities={activities}
              activeFileName={activeUploadedFile?.fileName}
              isHighlighted={isChartHighlighted}
              mode={workspaceTab}
              onModeChange={setWorkspaceTab}
              hideModeSwitcher
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              filterCriticalOnly={filterCriticalOnly}
              onFilterCriticalOnlyChange={setFilterCriticalOnly}
              onSelectActivity={handleSelectActivityFromChart}
              onUpdateActivities={onUpdateActivities}
            />
          )}

          {workspaceTab === 'table' && (
            <div className="space-y-4">
              {/* Activity Table Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by ID, task, or predecessor..."
                      aria-label="Filter activity table"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus:border-blue-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear filter"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setFilterCriticalOnly(!filterCriticalOnly)}
                    aria-pressed={filterCriticalOnly}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      filterCriticalOnly
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-semibold'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" aria-hidden="true" />
                    Critical Only
                  </button>

                  {activities.length > 1 && (
                    <button
                      type="button"
                      onClick={handleAlignSequence}
                      title="Sort table and Gantt rows strictly by Early Start, Early Finish, and predecessor sequence"
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <ArrowDownWideNarrow className="w-3.5 h-3.5" aria-hidden="true" />
                      Align Sequence
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs">
                  {activitiesWithPreds.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAllPredRows}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer whitespace-nowrap"
                    >
                      {allPredsExpanded ? 'Collapse all links' : 'Expand all links'}
                    </button>
                  )}
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                    {filteredActivityEntries.length} / {activities.length} rows
                  </span>
                </div>
              </div>

              {(cycleIds.length > 0 || duplicateIds.length > 0 || missingPredRefs.length > 0) && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <div className="space-y-0.5">
                    {cycleIds.length > 0 && (
                      <div>
                        Circular dependency detected involving{' '}
                        <strong className="font-mono">{cycleIds.join(', ')}</strong>. Remove the loop in Predecessors to restore exact CPM logic.
                      </div>
                    )}
                    {duplicateIds.length > 0 && (
                      <div>
                        Duplicate Activity IDs:{' '}
                        <strong className="font-mono">{duplicateIds.join(', ')}</strong>. Ensure each activity has a unique ID.
                      </div>
                    )}
                    {missingPredRefs.length > 0 && (
                      <div>
                        Missing predecessor links:{' '}
                        <strong className="font-mono">
                          {missingPredRefs.map(m => `${m.activityId}←${m.missingPredId}`).join(', ')}
                        </strong>
                        . Expand the row to remove or fix broken predecessor IDs.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Single Editable CPM & Dependency Table */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
                  <table className="w-full min-w-[1080px] text-left border-collapse text-xs text-slate-700 dark:text-slate-200">
                    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2.5 px-2.5 w-16 text-center">ID</th>
                        <th className="py-2.5 px-3 min-w-[240px]">Activity</th>
                        <th className="py-2.5 px-2 w-20 text-right">Duration</th>
                        <th className="py-2.5 px-2 w-28 text-center">Predecessors</th>
                        <th className="py-2.5 px-2 w-24 text-center">Relation</th>
                        <th className="py-2.5 px-2 w-16 text-right">Lag</th>
                        <th className="py-2.5 px-2 w-32 text-center">Start Date</th>
                        <th className="py-2.5 px-2 w-32 text-center">Finish Date</th>
                        <th className="py-2.5 px-2 w-24 text-right">ES / EF</th>
                        <th className="py-2.5 px-2 w-24 text-right">LS / LF</th>
                        <th className="py-2.5 px-2 w-16 text-right">Float</th>
                        <th className="py-2.5 px-2.5 w-28 text-left">Status</th>
                        <th className="py-2.5 px-2 w-10 text-center">
                          <span className="sr-only">Delete</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activities.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-12 px-4 text-center text-slate-500 dark:text-slate-400">
                            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                              No activities in this work program
                            </p>
                            <p className="text-xs mt-1">
                              Add your first site activity, load a sample CPM schedule, or import an MS Project / CSV file above.
                            </p>
                            <div className="mt-4 flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={handleAddNewActivity}
                                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 transition cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                Add First Activity
                              </button>
                              <button
                                type="button"
                                onClick={preloadSample}
                                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                              >
                                Load Sample
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : filteredActivityEntries.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-12 px-4 text-center text-slate-500 dark:text-slate-400">
                            <p>No activities match your current filter.</p>
                            {(searchQuery || filterCriticalOnly) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setFilterCriticalOnly(false);
                                }}
                                className="mt-2.5 px-3 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                              >
                                Clear Filter
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        filteredActivityEntries.map(({ item, idx }) => {
                          const predsList = item.predecessors
                            ? item.predecessors.split(',').map(s => s.trim()).filter(Boolean)
                            : [];
                          const isExpanded = expandedPredRowIds.has(item.id);
                          const isHighlighted = highlightedActivityId === item.id;
                          const isCritical = Boolean(item.critical);
                          const isNearCritical = !isCritical && item.float !== undefined && item.float > 0 && item.float < 15;

                          return (
                            <React.Fragment key={`row-${idx}`}>
                              <tr
                                ref={(el) => { rowRefs.current[item.id] = el; }}
                                className={`transition-colors ${
                                  isHighlighted
                                    ? 'bg-blue-100/70 dark:bg-blue-950/60'
                                    : isCritical
                                      ? 'bg-rose-50/45 dark:bg-rose-950/15 hover:bg-rose-50/80 dark:hover:bg-rose-950/25'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <td className="py-2 px-2 text-center">
                                  <BufferedTextInput
                                    value={item.id}
                                    ariaLabel={`Activity ID for row ${idx + 1}`}
                                    onCommit={(nextId) => handleRenameActivityId(idx, nextId)}
                                    className={`w-12 text-center font-mono font-bold text-xs rounded-md py-1 border outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                      isCritical
                                        ? 'bg-rose-600 text-white border-rose-600'
                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                    }`}
                                  />
                                </td>
                                <td className="py-2 px-2.5">
                                  <div className="flex items-center gap-1.5">
                                    {predsList.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => togglePredRow(item.id)}
                                        aria-expanded={isExpanded}
                                        aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${predsList.length} predecessor links for ${item.id}`}
                                        className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="w-4 shrink-0" aria-hidden="true" />
                                    )}
                                    <input
                                      type="text"
                                      value={item.name}
                                      aria-label={`Description for activity ${item.id}`}
                                      onChange={(e) => handleFieldChange(idx, 'name', e.target.value)}
                                      className="flex-1 min-w-0 bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:bg-white dark:focus:bg-slate-900 focus:border-blue-500 rounded-md px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 outline-none"
                                    />
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <BufferedNumberInput
                                    value={item.duration ?? 0}
                                    min={0}
                                    ariaLabel={`Duration in days for ${item.id}`}
                                    onCommit={(nextVal) => handleFieldChange(idx, 'duration', nextVal)}
                                    className="w-16 text-right font-mono tabular-nums font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  />
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <BufferedTextInput
                                    placeholder="None"
                                    value={item.predecessors || ''}
                                    ariaLabel={`Predecessors for ${item.id}`}
                                    onCommit={(nextVal) => handleFieldChange(idx, 'predecessors', nextVal)}
                                    className="w-24 text-center font-mono text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  />
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <select
                                    value={item.depType || 'FS'}
                                    aria-label={`Dependency relation type for ${item.id}`}
                                    onChange={(e) => handleFieldChange(idx, 'depType', e.target.value)}
                                    className="w-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  >
                                    <option value="FS">FS</option>
                                    <option value="SS">SS</option>
                                    <option value="FF">FF</option>
                                    <option value="SF">SF</option>
                                  </select>
                                </td>
                                <td className="py-2 px-2 text-right">
                                  <BufferedNumberInput
                                    value={item.lag !== undefined ? item.lag : 0}
                                    min={0}
                                    ariaLabel={`Lag days for ${item.id}`}
                                    onCommit={(nextVal) => handleFieldChange(idx, 'lag', nextVal)}
                                    className="w-14 text-right font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  />
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="date"
                                    value={toInputDate(item.start)}
                                    aria-label={`Start date for ${item.id}`}
                                    onChange={(e) => {
                                      if (e.target.value) handleFieldChange(idx, 'start', fromInputDate(e.target.value));
                                    }}
                                    className="w-[122px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 font-mono tabular-nums text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  />
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="date"
                                    value={toInputDate(item.finish)}
                                    aria-label={`Finish date for ${item.id}`}
                                    onChange={(e) => {
                                      if (e.target.value) handleFieldChange(idx, 'finish', fromInputDate(e.target.value));
                                    }}
                                    className="w-[122px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 font-mono tabular-nums text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                  />
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  D{item.est ?? 0}–D{item.eft ?? 0}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  D{item.lst ?? 0}–D{item.lft ?? 0}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                  <span
                                    className={
                                      isCritical
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : isNearCritical
                                          ? 'text-amber-700 dark:text-amber-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                    }
                                  >
                                    {item.float ?? 0}d
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-left text-[11px] font-medium whitespace-nowrap">
                                  {isCritical ? (
                                    <span className="text-rose-700 dark:text-rose-400 font-semibold">Critical</span>
                                  ) : isNearCritical ? (
                                    <span className="text-amber-700 dark:text-amber-400">Near-critical</span>
                                  ) : (item.duration || 0) === 0 ? (
                                    <span className="text-indigo-700 dark:text-indigo-400">Milestone</span>
                                  ) : (
                                    <span className="text-slate-500 dark:text-slate-400">Standard</span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteActivity(idx)}
                                    aria-label={`Delete activity ${item.id}`}
                                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>

                              {/* Collapsible individual predecessor link rows (canonical parser & anchor matching Gantt 1:1) */}
                              {isExpanded && getPredecessorLinks(item).map(linkDetail => {
                                const pid = linkDetail.id;
                                const pa = activities.find(x => x.id === pid);
                                if (!pa) {
                                  return (
                                    <tr
                                      key={`pred-${item.id}-${pid}`}
                                      className="bg-amber-50/80 dark:bg-amber-950/30 text-[11px]"
                                    >
                                      <td className="py-1.5 px-2 text-center text-amber-600 dark:text-amber-400 font-mono">!</td>
                                      <td className="py-1.5 px-3 text-amber-900 dark:text-amber-200" colSpan={11}>
                                        Missing predecessor ID <strong className="font-mono">{pid}</strong> — activity not found in schedule. Remove to restore clean logic.
                                      </td>
                                      <td className="py-1.5 px-2 text-center">
                                        <button
                                          type="button"
                                          onClick={() => handleRemovePredecessor(idx, pid)}
                                          aria-label={`Remove missing predecessor link ${pid} from ${item.id}`}
                                          className="p-1 rounded text-amber-700 dark:text-amber-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                }

                                let relEst = 0;
                                if (linkDetail.depType === 'FS') relEst = (pa.eft || 0) + linkDetail.lag;
                                else if (linkDetail.depType === 'SS') relEst = (pa.est || 0) + linkDetail.lag;
                                else if (linkDetail.depType === 'FF') relEst = (pa.eft || 0) + linkDetail.lag - (item.duration || 0);
                                else if (linkDetail.depType === 'SF') relEst = (pa.est || 0) + linkDetail.lag - (item.duration || 0);

                                const s = addCalendarDays(anchorDate, Math.max(0, relEst));
                                const f = addCalendarDays(anchorDate, Math.max(0, relEst) + (item.duration || 0));
                                const isDrivingLink = Boolean(
                                  item.critical && pa.critical && Math.abs((item.est || 0) - relEst) <= 0.5
                                );

                                return (
                                  <tr
                                    key={`pred-${item.id}-${pid}`}
                                    className="bg-slate-50/80 dark:bg-slate-800/40 text-[11px]"
                                  >
                                    <td className="py-1.5 px-2 text-center text-slate-400 font-mono">↳</td>
                                    <td className="py-1.5 px-3 text-slate-600 dark:text-slate-300" colSpan={2}>
                                      Link from <strong className="font-mono text-slate-900 dark:text-white">{pa.id}</strong>{' '}
                                      {pa.name} ({pa.duration}d)
                                    </td>
                                    <td className="py-1.5 px-2 text-center text-slate-400">—</td>
                                    <td className="py-1.5 px-2 text-center">
                                      <select
                                        value={linkDetail.depType || 'FS'}
                                        aria-label={`Relation from ${pid} to ${item.id}`}
                                        onChange={(e) => handlePredDetailChange(idx, pid, 'depType', e.target.value)}
                                        className="w-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1 py-0.5 font-mono text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                      >
                                        <option value="FS">FS</option>
                                        <option value="SS">SS</option>
                                        <option value="FF">FF</option>
                                        <option value="SF">SF</option>
                                      </select>
                                    </td>
                                    <td className="py-1.5 px-2 text-right">
                                      <BufferedNumberInput
                                        value={linkDetail.lag}
                                        min={0}
                                        ariaLabel={`Lag from ${pid} to ${item.id}`}
                                        onCommit={(nextVal) => handlePredDetailChange(idx, pid, 'lag', nextVal)}
                                        className="w-14 text-right font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-1 py-0.5 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                      />
                                    </td>
                                    <td className="py-1.5 px-2 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                      {formatScheduleDate(s)}
                                    </td>
                                    <td className="py-1.5 px-2 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                      {formatScheduleDate(f)}
                                    </td>
                                    <td colSpan={2} className="py-1.5 px-2 text-center text-slate-400">—</td>
                                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-500">
                                      {pa.float ?? 0}d
                                    </td>
                                    <td className="py-1.5 px-2.5 text-left">
                                      <span className={isDrivingLink ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-500'}>
                                        {isDrivingLink ? 'Driving link' : 'Non-driving'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePredecessor(idx, pid)}
                                        aria-label={`Remove predecessor link from ${pid} to ${item.id}`}
                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Relation types: <strong>FS</strong> Finish-to-Start, <strong>SS</strong> Start-to-Start, <strong>FF</strong> Finish-to-Finish, <strong>SF</strong> Start-to-Finish. Changes recalculate early/late dates, float, and the critical path automatically.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Column Mapping Modal */}
      <AnimatePresence>
        {mappingPreviewData && (
          <ColumnMappingModal
            previewData={mappingPreviewData}
            project={project}
            onApply={handleApplyColumnMapping}
            onClose={() => setMappingPreviewData(null)}
          />
        )}
      </AnimatePresence>

      {/* Accessible Delete Confirmation Modal */}
      <AnimatePresence>
        {showDeleteConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-schedule-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setShowDeleteConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
            >
              <div className="space-y-1.5">
                <h3 id="clear-schedule-title" className="text-sm font-bold text-slate-900 dark:text-white">
                  Clear CPM Schedule?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  This removes <strong>{activities.length} activities</strong>
                  {activeUploadedFile ? <> from <strong>{activeUploadedFile.fileName}</strong></> : null}{' '}
                  and clears the Gantt chart and network diagram. You can import a new file or load the sample schedule at any time.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSchedule}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition cursor-pointer"
                >
                  Clear Schedule
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
