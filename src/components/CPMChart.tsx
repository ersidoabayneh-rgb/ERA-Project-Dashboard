import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  ArrowRight,
  Layers,
  Network,
  RotateCcw,
  GitBranch,
  History,
  X,
  Link2,
  AlertTriangle,
  CheckCircle2,
  Unlink,
  ArrowDownWideNarrow
} from 'lucide-react';
import { Project, WorkProgramActivity } from '../types';
import {
  calculateCPM,
  resolveScheduleStartDate,
  getPredecessorLinks,
  addCalendarDays,
  findScheduleCycles,
  sortActivitiesBySequence
} from '../lib/mppParser';

export interface CPMChartProps {
  project: Project;
  activities: WorkProgramActivity[];
  activeFileName?: string;
  isHighlighted?: boolean;
  /** Controlled view mode when embedded in unified tabbed workspace */
  mode?: 'gantt' | 'network';
  onModeChange?: (mode: 'gantt' | 'network') => void;
  /** Hide internal mode switcher when parent renders unified tabs */
  hideModeSwitcher?: boolean;
  /** Optional shared search / critical filter state */
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  filterCriticalOnly?: boolean;
  onFilterCriticalOnlyChange?: (val: boolean) => void;
  /** Callback to jump to editing a specific activity in the Activity Table */
  onSelectActivity?: (activityId: string) => void;
  /** Optional callback to persist saved/cleared baseline schedule snapshots */
  onUpdateActivities?: (activities: WorkProgramActivity[]) => void;
}

export default function CPMChart({
  project,
  activities,
  isHighlighted,
  mode,
  onModeChange,
  hideModeSwitcher = false,
  searchQuery: externalSearch,
  onSearchQueryChange,
  filterCriticalOnly: externalCritical,
  onFilterCriticalOnlyChange,
  onSelectActivity,
  onUpdateActivities
}: CPMChartProps) {
  const [internalMode, setInternalMode] = useState<'gantt' | 'network'>('gantt');
  const [internalSearch, setInternalSearch] = useState('');
  const [internalCritical, setInternalCritical] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(0);
  const [activeActivityId, setActiveActivityId] = useState<string | null>(null);
  const [showDatesOnBars, setShowDatesOnBars] = useState(true);
  const [showFloatBars, setShowFloatBars] = useState(true);
  const [showDependencyLinks, setShowDependencyLinks] = useState(true);
  const [showBaselineVariance, setShowBaselineVariance] = useState(false);
  const [trackWidthPx, setTrackWidthPx] = useState<number>(800);

  // Interactive dependency linking & logic validation state
  const [isLinkMode, setIsLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);
  const [linkDepType, setLinkDepType] = useState<'FS' | 'SS' | 'FF' | 'SF'>('FS');
  const [linkLag, setLinkLag] = useState<number>(0);
  const [selectedEdge, setSelectedEdge] = useState<{ fromId: string; toId: string; depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number } | null>(null);
  const [showLogicDetails, setShowLogicDetails] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Canonical idempotent CPM normalization guarantees Gantt, Network, and Table always match 1:1
  const chartActivities = useMemo(
    () => calculateCPM(activities, project.startDate),
    [activities, project.startDate]
  );

  // Baseline summary & per-activity variance metrics (only real saved baseline fields — zero mock data)
  const baselineSummary = useMemo(() => {
    let baselineCount = 0;
    let maxBaselineEft = 0;
    let maxActualEft = 0;
    let delayedCount = 0;
    let aheadCount = 0;
    let onTrackCount = 0;
    let maxDelayDays = 0;
    let maxGainDays = 0;

    chartActivities.forEach(a => {
      const eft = a.eft || 0;
      if (eft > maxActualEft) maxActualEft = eft;

      if (a.baselineEst !== undefined && a.baselineEft !== undefined) {
        baselineCount++;
        if (a.baselineEft > maxBaselineEft) maxBaselineEft = a.baselineEft;
        const finishVar = eft - a.baselineEft;
        const startVar = (a.est || 0) - a.baselineEst;
        if (finishVar > 0) {
          delayedCount++;
          if (finishVar > maxDelayDays) maxDelayDays = finishVar;
        } else if (finishVar < 0) {
          aheadCount++;
          if (Math.abs(finishVar) > maxGainDays) maxGainDays = Math.abs(finishVar);
        } else if (startVar === 0) {
          onTrackCount++;
        } else if (startVar > 0) {
          delayedCount++;
        } else {
          aheadCount++;
        }
      }
    });

    return {
      hasBaseline: baselineCount > 0,
      baselineCount,
      maxBaselineEft,
      delayedCount,
      aheadCount,
      onTrackCount,
      maxDelayDays,
      maxGainDays,
      projectFinishSlip: baselineCount > 0 ? maxActualEft - maxBaselineEft : 0
    };
  }, [chartActivities]);

  const isBaselineActive = showBaselineVariance && baselineSummary.hasBaseline;
  const GANTT_ROW_HEIGHT = isBaselineActive ? 68 : 56;
  const BAR_CENTER_Y = isBaselineActive ? 23 : 28;

  const handleSaveBaseline = () => {
    if (!onUpdateActivities || chartActivities.length === 0) return;
    const updated = chartActivities.map(a => ({
      ...a,
      baselineEst: a.est ?? 0,
      baselineEft: a.eft ?? 0,
      baselineDuration: a.duration ?? 0,
      baselineStart: a.start,
      baselineFinish: a.finish
    }));
    onUpdateActivities(updated);
    setShowBaselineVariance(true);
  };

  const handleClearBaseline = () => {
    if (!onUpdateActivities) return;
    const updated = chartActivities.map(({ baselineEst, baselineEft, baselineDuration, baselineStart, baselineFinish, ...rest }) => rest);
    onUpdateActivities(updated);
  };

  const activeTab = mode ?? internalMode;
  const setActiveTab = (next: 'gantt' | 'network') => {
    if (onModeChange) onModeChange(next);
    else setInternalMode(next);
  };

  const searchQuery = externalSearch ?? internalSearch;
  const setSearchQuery = (q: string) => {
    if (onSearchQueryChange) onSearchQueryChange(q);
    else setInternalSearch(q);
  };

  const filterCriticalOnly = externalCritical ?? internalCritical;
  const setFilterCriticalOnly = (val: boolean) => {
    if (onFilterCriticalOnlyChange) onFilterCriticalOnlyChange(val);
    else setInternalCritical(val);
  };

  // Filter activities for search & critical path toggle (preserves exact Table sequence 1:1)
  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return chartActivities.filter(a => {
      if (filterCriticalOnly && !a.critical) return false;
      if (!q) return true;
      return (
        (a.id || '').toLowerCase().includes(q) ||
        (a.name || '').toLowerCase().includes(q) ||
        (a.predecessors || '').toLowerCase().includes(q) ||
        (a.start || '').toLowerCase().includes(q) ||
        (a.finish || '').toLowerCase().includes(q)
      );
    });
  }, [chartActivities, searchQuery, filterCriticalOnly]);

  const ganttScrollRef = useRef<HTMLDivElement>(null);
  const ganttTrackRef = useRef<HTMLDivElement>(null);
  const networkScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ganttTrackRef.current;
    if (!el || activeTab !== 'gantt') return;
    const updateWidth = () => {
      const nextWidth = Math.round(el.getBoundingClientRect().width);
      if (nextWidth > 0) setTrackWidthPx(nextWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, zoomLevel, chartActivities.length, filteredActivities.length]);

  const handleHorizontalScroll = (ref: React.RefObject<HTMLDivElement | null>, direction: 'left' | 'right') => {
    if (!ref.current) return;
    ref.current.scrollBy({ left: direction === 'left' ? -360 : 360, behavior: 'smooth' });
  };

  // Compute timeline bounds using the exact same Day-0 anchor as calculateCPM and WorkProgramView
  const { totalDuration, firstStartDate } = useMemo(() => {
    let maxEft = 0;
    chartActivities.forEach(a => {
      if ((a.eft || 0) > maxEft) maxEft = a.eft || 0;
    });

    return {
      totalDuration: maxEft,
      firstStartDate: resolveScheduleStartDate(chartActivities, project.startDate)
    };
  }, [chartActivities, project.startDate]);

  const effectiveMaxDay = isBaselineActive
    ? Math.max(totalDuration, baselineSummary.maxBaselineEft)
    : totalDuration;

  // Adaptive timeline tick marks covering both actual and baseline finishes
  const timelineTicks = useMemo(() => {
    if (effectiveMaxDay <= 0) return [0];
    let interval = 5;
    if (effectiveMaxDay > 900) interval = 120;
    else if (effectiveMaxDay > 600) interval = 90;
    else if (effectiveMaxDay > 360) interval = 60;
    else if (effectiveMaxDay > 150) interval = 30;
    else if (effectiveMaxDay > 80) interval = 15;
    else if (effectiveMaxDay > 40) interval = 10;
    else if (effectiveMaxDay < 15) interval = 2;

    const ticks: number[] = [];
    for (let i = 0; i <= effectiveMaxDay + Math.ceil(interval * 0.5); i += interval) {
      ticks.push(i);
    }
    return ticks;
  }, [effectiveMaxDay]);

  // Build topological layers for the AON network diagram (respecting active filter)
  const networkLevels = useMemo(() => {
    const source = filteredActivities;
    if (source.length === 0) return [];

    const sourceIds = new Set(source.map(a => a.id));
    const sourceMap = new Map(source.map(a => [a.id, a]));
    const levelsMap: Record<string, number> = {};
    const visiting = new Set<string>();

    const getLevel = (actId: string): number => {
      if (levelsMap[actId] !== undefined) return levelsMap[actId];
      if (visiting.has(actId)) return 0;
      visiting.add(actId);

      const act = sourceMap.get(actId);
      if (!act) {
        visiting.delete(actId);
        return 0;
      }

      const preds = getPredecessorLinks(act)
        .map(p => p.id)
        .filter(p => sourceIds.has(p));

      if (preds.length === 0) {
        levelsMap[actId] = 0;
        visiting.delete(actId);
        return 0;
      }

      let maxP = 0;
      preds.forEach(p => {
        maxP = Math.max(maxP, getLevel(p) + 1);
      });

      levelsMap[actId] = maxP;
      visiting.delete(actId);
      return maxP;
    };

    source.forEach(a => getLevel(a.id));

    const grouped: Record<number, WorkProgramActivity[]> = {};
    source.forEach(a => {
      const lvl = levelsMap[a.id] || 0;
      if (!grouped[lvl]) grouped[lvl] = [];
      grouped[lvl].push(a);
    });

    return Object.keys(grouped)
      .map(Number)
      .sort((a, b) => a - b)
      .map(lvl => ({ level: lvl, nodes: grouped[lvl] }));
  }, [filteredActivities]);

  // Predecessor and successor lookup maps using the canonical link parser shared with calculateCPM
  const { predecessorsById, successorsById } = useMemo(() => {
    const predMap = new Map<string, Array<{ id: string; depType: string; lag: number }>>();
    const succMap = new Map<string, Array<{ id: string; depType: string; lag: number }>>();

    chartActivities.forEach(a => {
      if (!predMap.has(a.id)) predMap.set(a.id, []);
      if (!succMap.has(a.id)) succMap.set(a.id, []);
    });

    chartActivities.forEach(a => {
      const links = getPredecessorLinks(a);
      links.forEach(({ id: pid, depType, lag }) => {
        if (!predMap.has(a.id)) predMap.set(a.id, []);
        predMap.get(a.id)!.push({ id: pid, depType, lag });
        if (!succMap.has(pid)) succMap.set(pid, []);
        succMap.get(pid)!.push({ id: a.id, depType, lag });
      });
    });

    return { predecessorsById: predMap, successorsById: succMap };
  }, [chartActivities]);

  // Live predecessor / successor logic validation across the Gantt schedule
  const logicValidation = useMemo(() => {
    const idSet = new Set(chartActivities.map(a => a.id));
    const rowIndexById = new Map<string, number>();
    chartActivities.forEach((a, i) => rowIndexById.set(a.id, i));

    const cycleIds = findScheduleCycles(chartActivities);
    const idCounts = new Map<string, number>();
    chartActivities.forEach(a => {
      if (a.id) idCounts.set(a.id, (idCounts.get(a.id) || 0) + 1);
    });
    const duplicateIds = Array.from(idCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([id]) => id);
    const missingRefs: Array<{ activityId: string; missingPredId: string }> = [];
    const outOfOrderLinks: Array<{ fromId: string; toId: string }> = [];
    const openStarts: string[] = [];
    const openFinishes: string[] = [];

    chartActivities.forEach((a, idx) => {
      const links = getPredecessorLinks(a);
      const validPreds = links.filter(l => idSet.has(l.id));
      links.forEach(l => {
        if (!idSet.has(l.id)) {
          missingRefs.push({ activityId: a.id, missingPredId: l.id });
        } else {
          const predRowIdx = rowIndexById.get(l.id);
          if (predRowIdx !== undefined && predRowIdx > idx) {
            outOfOrderLinks.push({ fromId: l.id, toId: a.id });
          }
        }
      });

      const succs = (successorsById.get(a.id) || []).filter(s => idSet.has(s.id));
      if (idx > 0 && validPreds.length === 0) openStarts.push(a.id);
      if (idx < chartActivities.length - 1 && succs.length === 0) openFinishes.push(a.id);
    });

    const errorCount = cycleIds.length + duplicateIds.length + missingRefs.length;
    const warningCount = outOfOrderLinks.length;
    return {
      cycleIds,
      duplicateIds,
      missingRefs,
      outOfOrderLinks,
      openStarts,
      openFinishes,
      errorCount,
      warningCount,
      isValid: errorCount === 0 && warningCount === 0
    };
  }, [chartActivities, successorsById]);

  // Reset transient interaction state when switching projects
  useEffect(() => {
    setIsLinkMode(false);
    setLinkSourceId(null);
    setSelectedEdge(null);
    setLinkFeedback(null);
    setActiveActivityId(null);
    setShowLogicDetails(false);
  }, [project.id]);

  // Escape exits active linking mode, closes edge editor, or dismisses link feedback
  useEffect(() => {
    if (!isLinkMode && !selectedEdge && !linkFeedback) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLinkMode(false);
        setLinkSourceId(null);
        setSelectedEdge(null);
        setLinkFeedback(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLinkMode, selectedEdge, linkFeedback]);

  // Clear stale link source or selected edge if activities are renamed/deleted externally
  useEffect(() => {
    if (linkSourceId && !chartActivities.some(a => a.id === linkSourceId)) {
      setLinkSourceId(null);
    }
    if (selectedEdge) {
      const targetAct = chartActivities.find(a => a.id === selectedEdge.toId);
      const edgeExists = targetAct
        ? getPredecessorLinks(targetAct).some(l => l.id === selectedEdge.fromId)
        : false;
      if (!edgeExists) setSelectedEdge(null);
    }
  }, [chartActivities, linkSourceId, selectedEdge]);

  // Check whether adding fromId -> toId would create a circular dependency loop
  const wouldCreateCycle = (fromId: string, toId: string): string[] | null => {
    if (fromId === toId) return [fromId, toId];
    // BFS/DFS from toId following outgoing edges; if we can reach fromId, adding fromId -> toId closes a loop
    const parent = new Map<string, string | null>();
    const queue: string[] = [toId];
    parent.set(toId, null);
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const succs = successorsById.get(cur) || [];
      for (const s of succs) {
        if (s.id === fromId) {
          const path = [fromId];
          let trace: string | null = cur;
          while (trace) {
            path.unshift(trace);
            trace = parent.get(trace) ?? null;
          }
          return [...path, fromId];
        }
        if (!parent.has(s.id)) {
          parent.set(s.id, cur);
          queue.push(s.id);
        }
      }
    }
    return null;
  };

  const commitActivities = (nextActs: WorkProgramActivity[]) => {
    if (!onUpdateActivities) return;
    const recalculated = calculateCPM(nextActs, project.startDate);
    onUpdateActivities(recalculated);
  };

  const showTempFeedback = (type: 'success' | 'error', message: string) => {
    setLinkFeedback({ type, message });
  };

  const handleLinkClick = (targetId: string) => {
    if (!isLinkMode || !onUpdateActivities) return;
    if (!linkSourceId) {
      setLinkSourceId(targetId);
      setSelectedEdge(null);
      setLinkFeedback(null);
      return;
    }
    if (linkSourceId === targetId) {
      showTempFeedback('error', `Cannot link ${targetId} to itself.`);
      setLinkSourceId(null);
      return;
    }
    if (!chartActivities.some(a => a.id === linkSourceId)) {
      setLinkSourceId(targetId);
      setLinkFeedback(null);
      return;
    }
    const targetAct = chartActivities.find(a => a.id === targetId);
    if (!targetAct) return;
    const existingLinks = getPredecessorLinks(targetAct);
    if (existingLinks.some(l => l.id === linkSourceId)) {
      showTempFeedback('error', `Link ${linkSourceId} → ${targetId} already exists.`);
      setLinkSourceId(null);
      return;
    }
    const cyclePath = wouldCreateCycle(linkSourceId, targetId);
    if (cyclePath) {
      showTempFeedback('error', `Blocked circular link: ${cyclePath.join(' → ')}.`);
      setLinkSourceId(null);
      return;
    }

    const cleanLag = Math.max(0, Math.round(Number(linkLag) || 0));
    const updated = chartActivities.map(a => {
      if (a.id !== targetId) return a;
      const preds = existingLinks.map(l => l.id).concat(linkSourceId);
      const nextDetails: Record<string, { depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }> = {
        ...(a.predDetails || {})
      };
      nextDetails[linkSourceId] = { depType: linkDepType, lag: cleanLag };
      const firstPred = preds[0];
      return {
        ...a,
        manualStart: false,
        manualFinish: false,
        predecessors: preds.join(', '),
        predDetails: nextDetails,
        depType: firstPred === linkSourceId ? linkDepType : (nextDetails[firstPred]?.depType || a.depType || 'FS'),
        lag: firstPred === linkSourceId ? cleanLag : (nextDetails[firstPred]?.lag ?? a.lag ?? 0)
      };
    });

    commitActivities(updated);
    showTempFeedback('success', `Linked ${linkSourceId} → ${targetId} (${linkDepType}${cleanLag ? `+${cleanLag}d` : ''}). Dates recalculated.`);
    setLinkSourceId(null);
  };

  const handleUpdateEdge = (fromId: string, toId: string, depType: 'FS' | 'SS' | 'FF' | 'SF', lag: number) => {
    if (!onUpdateActivities) return;
    const cleanLag = Math.max(0, Math.round(Number(lag) || 0));
    const updated = chartActivities.map(a => {
      if (a.id !== toId) return a;
      const links = getPredecessorLinks(a);
      const nextDetails: Record<string, { depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }> = {
        ...(a.predDetails || {})
      };
      nextDetails[fromId] = { depType, lag: cleanLag };
      const firstId = links[0]?.id;
      return {
        ...a,
        manualStart: false,
        manualFinish: false,
        predDetails: nextDetails,
        depType: firstId === fromId ? depType : (a.depType || 'FS'),
        lag: firstId === fromId ? cleanLag : (a.lag || 0)
      };
    });
    commitActivities(updated);
    setSelectedEdge({ fromId, toId, depType, lag: cleanLag });
    showTempFeedback('success', `Updated ${fromId} → ${toId} to ${depType}${cleanLag ? `+${cleanLag}d` : ''}.`);
  };

  const handleRemoveEdge = (fromId: string, toId: string) => {
    if (!onUpdateActivities) return;
    const updated = chartActivities.map(a => {
      if (a.id !== toId) return a;
      const remaining = getPredecessorLinks(a).filter(l => l.id !== fromId);
      const nextDetails: Record<string, { depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }> = {
        ...(a.predDetails || {})
      };
      delete nextDetails[fromId];
      const nextFirst = remaining[0];
      return {
        ...a,
        manualStart: false,
        manualFinish: false,
        predecessors: remaining.map(l => l.id).join(', '),
        predDetails: nextDetails,
        depType: nextFirst ? (nextDetails[nextFirst.id]?.depType || nextFirst.depType) : 'FS',
        lag: nextFirst ? (nextDetails[nextFirst.id]?.lag ?? nextFirst.lag) : 0
      };
    });
    commitActivities(updated);
    setSelectedEdge(null);
    showTempFeedback('success', `Removed link ${fromId} → ${toId}.`);
  };

  const handleAlignOrder = () => {
    if (!onUpdateActivities || chartActivities.length < 2) return;
    const sorted = sortActivitiesBySequence(chartActivities, project.startDate);
    onUpdateActivities(sorted);
    showTempFeedback('success', 'Sequence aligned strictly to predecessor order and Early Start.');
  };

  const axisSpan = Math.max(effectiveMaxDay + Math.max(2, Math.ceil(effectiveMaxDay * 0.04)), 10);
  const getRelativePosition = (days: number) => Math.max(0, Math.min(100, (days / axisSpan) * 100));

  // At zoom 0, fit the entire Gantt chart cleanly inside the container (100% width, no horizontal overflow)
  const ganttCanvasStyle = useMemo<React.CSSProperties>(() => {
    if (zoomLevel === 0) {
      return { width: '100%' };
    }
    return { width: `${100 + zoomLevel}%` };
  }, [zoomLevel]);

  // Compute SVG dependency connector paths matching exact filtered row positions and track width
  const dependencyEdges = useMemo(() => {
    if (!showDependencyLinks || filteredActivities.length === 0 || trackWidthPx <= 0) return [];
    const indexById = new Map<string, number>();
    const itemById = new Map<string, WorkProgramActivity>();
    filteredActivities.forEach((a, i) => {
      indexById.set(a.id, i);
      itemById.set(a.id, a);
    });

    const getX = (day: number) => (Math.max(0, Math.min(axisSpan, day)) / axisSpan) * trackWidthPx;
    const edges: Array<{
      key: string;
      fromId: string;
      toId: string;
      depType: string;
      lag: number;
      d: string;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      labelX: number;
      labelY: number;
      isCriticalLink: boolean;
      relation: 'incoming' | 'outgoing' | 'neutral';
    }> = [];

    filteredActivities.forEach((succ, succIdx) => {
      const preds = predecessorsById.get(succ.id) || [];
      preds.forEach(({ id: predId, depType, lag }) => {
        const predIdx = indexById.get(predId);
        const pred = itemById.get(predId);
        if (predIdx === undefined || !pred) return;

        const predIsMilestone = (pred.duration || 0) === 0;
        const succIsMilestone = (succ.duration || 0) === 0;
        const y1 = predIdx * GANTT_ROW_HEIGHT + BAR_CENTER_Y;
        const y2 = succIdx * GANTT_ROW_HEIGHT + BAR_CENTER_Y;

        const predStartX = getX(pred.est || 0);
        const predEndX = predIsMilestone ? predStartX : Math.max(predStartX + (zoomLevel === 0 ? 6 : 12), getX(pred.eft || 0));
        const succStartX = getX(succ.est || 0);
        const succEndX = succIsMilestone ? succStartX : Math.max(succStartX + (zoomLevel === 0 ? 6 : 12), getX(succ.eft || 0));

        let x1 = predEndX;
        let x2 = succStartX;
        if (depType === 'SS') {
          x1 = predStartX;
          x2 = succStartX;
        } else if (depType === 'FF') {
          x1 = predEndX;
          x2 = succEndX;
        } else if (depType === 'SF') {
          x1 = predStartX;
          x2 = succEndX;
        }

        const dir = y2 >= y1 ? 1 : -1;
        const midY = y1 + dir * (GANTT_ROW_HEIGHT / 2);
        const xStartEdge = predIsMilestone ? predStartX : (depType === 'SS' || depType === 'SF' ? predStartX : predEndX);
        const xEndEdge = succIsMilestone ? succStartX : (depType === 'FF' || depType === 'SF' ? succEndX : succStartX);
        const arrowGap = 3;

        let d = '';
        let labelX = (x1 + x2) / 2;
        let labelY = (y1 + y2) / 2;

        if (depType === 'FS') {
          if (x2 >= x1 + 18) {
            const turnX = Math.min(x1 + 14, (x1 + x2) / 2);
            d = `M ${x1} ${y1} L ${turnX} ${y1} L ${turnX} ${y2} L ${x2 - arrowGap} ${y2}`;
            labelX = turnX;
            labelY = y1 + (y2 - y1) * 0.5;
          } else {
            const exitX = Math.min(trackWidthPx - 6, x1 + 12);
            const entryX = Math.max(6, x2 - 14);
            d = `M ${x1} ${y1} L ${exitX} ${y1} L ${exitX} ${midY} L ${entryX} ${midY} L ${entryX} ${y2} L ${x2 - arrowGap} ${y2}`;
            labelX = (exitX + entryX) / 2;
            labelY = midY;
          }
        } else if (depType === 'SS') {
          const stubX = Math.max(6, Math.min(x1, x2) - 14);
          d = `M ${x1} ${y1} L ${stubX} ${y1} L ${stubX} ${y2} L ${x2 - arrowGap} ${y2}`;
          labelX = stubX;
          labelY = y1 + (y2 - y1) * 0.5;
        } else if (depType === 'FF') {
          const stubX = Math.min(trackWidthPx - 6, Math.max(x1, x2) + 14);
          d = `M ${x1} ${y1} L ${stubX} ${y1} L ${stubX} ${y2} L ${x2 + arrowGap} ${y2}`;
          labelX = stubX;
          labelY = y1 + (y2 - y1) * 0.5;
        } else {
          // SF
          const exitX = Math.max(6, x1 - 12);
          const entryX = Math.min(trackWidthPx - 6, x2 + 14);
          d = `M ${x1} ${y1} L ${exitX} ${y1} L ${exitX} ${midY} L ${entryX} ${midY} L ${entryX} ${y2} L ${x2 + arrowGap} ${y2}`;
          labelX = (exitX + entryX) / 2;
          labelY = midY;
        }

        const expectedEst =
          depType === 'FS'
            ? (pred.eft || 0) + lag
            : depType === 'SS'
              ? (pred.est || 0) + lag
              : depType === 'FF'
                ? (pred.eft || 0) + lag - (succ.duration || 0)
                : (pred.est || 0) + lag - (succ.duration || 0);
        const isCriticalLink = Boolean(pred.critical && succ.critical && Math.abs((succ.est || 0) - expectedEst) <= 0.5);

        let relation: 'incoming' | 'outgoing' | 'neutral' = 'neutral';
        if (activeActivityId === succ.id) relation = 'incoming';
        else if (activeActivityId === pred.id) relation = 'outgoing';

        edges.push({
          key: `${pred.id}->${succ.id}-${depType}`,
          fromId: pred.id,
          toId: succ.id,
          depType,
          lag,
          d,
          startX: xStartEdge,
          startY: y1,
          endX: xEndEdge,
          endY: y2,
          labelX,
          labelY,
          isCriticalLink,
          relation
        });
      });
    });

    // Paint critical links above neutral, and hovered incoming/outgoing links on top
    return edges.sort((a, b) => {
      const score = (e: typeof a) => (e.relation !== 'neutral' ? 2 : e.isCriticalLink ? 1 : 0);
      return score(a) - score(b);
    });
  }, [showDependencyLinks, filteredActivities, predecessorsById, trackWidthPx, axisSpan, zoomLevel, activeActivityId, GANTT_ROW_HEIGHT, BAR_CENTER_Y]);

  const formatOffsetDate = (offsetDays: number) => {
    const d = addCalendarDays(firstStartDate, offsetDays);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const activeActivity = useMemo(
    () => (activeActivityId ? chartActivities.find(a => a.id === activeActivityId) || null : null),
    [activeActivityId, chartActivities]
  );

  // Determine predecessor/successor highlight sets for the currently inspected node
  const { relatedPredIds, relatedSuccIds } = useMemo(() => {
    const preds = new Set<string>();
    const succs = new Set<string>();
    if (!activeActivity) return { relatedPredIds: preds, relatedSuccIds: succs };
    (predecessorsById.get(activeActivity.id) || []).forEach(p => preds.add(p.id));
    (successorsById.get(activeActivity.id) || []).forEach(s => succs.add(s.id));
    return { relatedPredIds: preds, relatedSuccIds: succs };
  }, [activeActivity, predecessorsById, successorsById]);

  if (chartActivities.length === 0) {
    return (
      <div className="py-16 px-6 text-center bg-slate-50/70 dark:bg-slate-900/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
        <Clock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          No schedule activities yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          Import an MS Project (.mpp, .xml) or CSV schedule, load the standard sample schedule, or add activities manually to visualize the critical path.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`space-y-4 transition-shadow duration-200 rounded-xl ${
        isHighlighted ? 'ring-2 ring-blue-500/40 ring-offset-2 dark:ring-offset-slate-900' : ''
      }`}
    >
      {/* Unified Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!hideModeSwitcher && (
            <div
              role="tablist"
              aria-label="Schedule visualization mode"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-700"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'gantt'}
                onClick={() => setActiveTab('gantt')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  activeTab === 'gantt'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                Gantt Timeline
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'network'}
                onClick={() => setActiveTab('network')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  activeTab === 'network'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Network className="w-3.5 h-3.5" aria-hidden="true" />
                Network Diagram
              </button>
            </div>
          )}

          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by ID, task, or predecessor..."
              aria-label="Filter schedule activities"
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus:border-blue-500 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search filter"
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
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              filterCriticalOnly
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 font-semibold'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Filter className="w-3.5 h-3.5" aria-hidden="true" />
            Critical Only
          </button>
        </div>

        {/* Right View Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'gantt' && (
            <>
              {onUpdateActivities && (
                <button
                  type="button"
                  onClick={() => {
                    setIsLinkMode(prev => !prev);
                    setLinkSourceId(null);
                    setSelectedEdge(null);
                    setLinkFeedback(null);
                  }}
                  aria-pressed={isLinkMode}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isLinkMode
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Link Tasks
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDependencyLinks(!showDependencyLinks)}
                aria-pressed={showDependencyLinks}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  showDependencyLinks
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                Links
              </button>

              <button
                type="button"
                onClick={() => setShowDatesOnBars(!showDatesOnBars)}
                aria-pressed={showDatesOnBars}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  showDatesOnBars
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Bar Dates
              </button>

              <button
                type="button"
                onClick={() => setShowFloatBars(!showFloatBars)}
                aria-pressed={showFloatBars}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  showFloatBars
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 font-semibold'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Float Buffers
              </button>

              <button
                type="button"
                onClick={() => setShowBaselineVariance(prev => !prev)}
                aria-pressed={showBaselineVariance}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  showBaselineVariance
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                Variance
              </button>

              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 divide-x divide-slate-200 dark:divide-slate-700">
                <button
                  type="button"
                  onClick={() => setZoomLevel(z => Math.max(0, z - 50))}
                  disabled={zoomLevel === 0}
                  aria-label="Zoom out timeline"
                  className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-l-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span
                  className="px-2 text-[11px] font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200 min-w-[60px] text-center whitespace-nowrap"
                  title={zoomLevel === 0 ? '0 zoom — fit to screen' : `Zoomed in +${zoomLevel}%`}
                >
                  {zoomLevel === 0 ? '0 Zoom' : `+${zoomLevel}%`}
                </span>
                <button
                  type="button"
                  onClick={() => setZoomLevel(z => Math.min(400, z + 50))}
                  disabled={zoomLevel >= 400}
                  aria-label="Zoom in timeline"
                  className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {zoomLevel > 0 && (
                  <button
                    type="button"
                    onClick={() => setZoomLevel(0)}
                    aria-label="Reset to 0 zoom (fit to screen)"
                    title="Reset to 0 zoom"
                    className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-r-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </>
          )}

          {(activeTab === 'network' || zoomLevel > 0) && (
            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 divide-x divide-slate-200 dark:divide-slate-700">
              <button
                type="button"
                onClick={() => handleHorizontalScroll(activeTab === 'gantt' ? ganttScrollRef : networkScrollRef, 'left')}
                aria-label={`Scroll ${activeTab} chart left`}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleHorizontalScroll(activeTab === 'gantt' ? ganttScrollRef : networkScrollRef, 'right')}
                aria-label={`Scroll ${activeTab} chart right`}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-r-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* GANTT TIMELINE */}
      {activeTab === 'gantt' && (
        <div className="gantt-chart-container border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
          {/* Interactive Link Builder & Live Logic Validation Strip */}
          <div className="px-4 py-2 bg-slate-50/70 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {isLinkMode && onUpdateActivities ? (
                <>
                  <span className="font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                    {linkSourceId
                      ? `Select successor for ${linkSourceId}`
                      : 'Select predecessor task'}
                  </span>
                  <select
                    value={linkDepType}
                    onChange={e => setLinkDepType(e.target.value as 'FS' | 'SS' | 'FF' | 'SF')}
                    aria-label="New dependency relation type"
                    className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-100"
                  >
                    <option value="FS">FS</option>
                    <option value="SS">SS</option>
                    <option value="FF">FF</option>
                    <option value="SF">SF</option>
                  </select>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                    Lag
                    <input
                      type="number"
                      min={0}
                      value={linkLag}
                      onChange={e => setLinkLag(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      aria-label="New dependency lag days"
                      className="w-12 px-1.5 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-mono tabular-nums text-right"
                    />
                    d
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsLinkMode(false);
                      setLinkSourceId(null);
                    }}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Done
                  </button>
                </>
              ) : selectedEdge && onUpdateActivities ? (
                <>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {selectedEdge.fromId} → {selectedEdge.toId}
                  </span>
                  <select
                    value={selectedEdge.depType}
                    onChange={e => handleUpdateEdge(selectedEdge.fromId, selectedEdge.toId, e.target.value as 'FS' | 'SS' | 'FF' | 'SF', selectedEdge.lag)}
                    aria-label="Edit dependency relation type"
                    className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-mono"
                  >
                    <option value="FS">FS</option>
                    <option value="SS">SS</option>
                    <option value="FF">FF</option>
                    <option value="SF">SF</option>
                  </select>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                    Lag
                    <input
                      type="number"
                      min={0}
                      value={selectedEdge.lag}
                      onChange={e => handleUpdateEdge(selectedEdge.fromId, selectedEdge.toId, selectedEdge.depType, parseInt(e.target.value, 10) || 0)}
                      aria-label="Edit dependency lag days"
                      className="w-12 px-1.5 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-mono tabular-nums text-right"
                    />
                    d
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRemoveEdge(selectedEdge.fromId, selectedEdge.toId)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Unlink className="w-3 h-3" aria-hidden="true" />
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEdge(null)}
                    aria-label="Close link editor"
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowLogicDetails(prev => !prev)}
                  aria-expanded={showLogicDetails}
                  className={`inline-flex items-center gap-1.5 font-medium cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    logicValidation.errorCount > 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : logicValidation.warningCount > 0
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {logicValidation.isValid ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="tabular-nums">
                    {logicValidation.errorCount > 0
                      ? `${logicValidation.errorCount} logic error${logicValidation.errorCount > 1 ? 's' : ''}`
                      : logicValidation.warningCount > 0
                        ? `${logicValidation.warningCount} sequence warning${logicValidation.warningCount > 1 ? 's' : ''}`
                        : 'Logic valid'}
                    {' · '}
                    {logicValidation.openStarts.length + logicValidation.openFinishes.length} open ends
                  </span>
                </button>
              )}

              {linkFeedback && (
                <span
                  role="status"
                  className={`text-[11px] font-medium ml-2 ${
                    linkFeedback.type === 'error'
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {linkFeedback.message}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {logicValidation.outOfOrderLinks.length > 0 && onUpdateActivities && (
                <button
                  type="button"
                  onClick={handleAlignOrder}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
                >
                  <ArrowDownWideNarrow className="w-3 h-3" aria-hidden="true" />
                  Align Order
                </button>
              )}
              {!isLinkMode && !selectedEdge && onUpdateActivities && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                  Click any arrow to edit or remove link
                </span>
              )}
            </div>
          </div>

          {showLogicDetails && (
            <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Cycles &amp; missing links ({logicValidation.errorCount})
                </div>
                {logicValidation.cycleIds.length === 0 && logicValidation.duplicateIds.length === 0 && logicValidation.missingRefs.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">No circular, duplicate, or dangling predecessors.</p>
                ) : (
                  <ul className="space-y-0.5 text-rose-700 dark:text-rose-400 font-mono">
                    {logicValidation.cycleIds.length > 0 && (
                      <li>Cycle: {logicValidation.cycleIds.join(', ')}</li>
                    )}
                    {logicValidation.duplicateIds.length > 0 && (
                      <li>Duplicate ID: {logicValidation.duplicateIds.join(', ')}</li>
                    )}
                    {logicValidation.missingRefs.map(m => (
                      <li key={`${m.activityId}-${m.missingPredId}`}>
                        {m.activityId}: missing {m.missingPredId}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-0.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Out-of-order rows ({logicValidation.outOfOrderLinks.length})
                </div>
                {logicValidation.outOfOrderLinks.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">All predecessors precede successors.</p>
                ) : (
                  <div className="text-amber-700 dark:text-amber-400 font-mono">
                    {logicValidation.outOfOrderLinks.slice(0, 6).map(l => `${l.fromId}→${l.toId}`).join(', ')}
                    {logicValidation.outOfOrderLinks.length > 6 ? ` +${logicValidation.outOfOrderLinks.length - 6}` : ''}
                  </div>
                )}
              </div>

              <div className="space-y-0.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Open ends ({logicValidation.openStarts.length + logicValidation.openFinishes.length})
                </div>
                <div className="text-slate-500 dark:text-slate-400 font-mono">
                  <div>No pred: {logicValidation.openStarts.length > 0 ? logicValidation.openStarts.join(', ') : 'None'}</div>
                  <div>No succ: {logicValidation.openFinishes.length > 0 ? logicValidation.openFinishes.join(', ') : 'None'}</div>
                </div>
              </div>
            </div>
          )}

          {/* Baseline Variance Summary & Controls Strip */}
          {showBaselineVariance && (
            <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
              {baselineSummary.hasBaseline ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums font-mono text-[11px]">
                  <span className="font-sans font-semibold text-slate-800 dark:text-slate-100">
                    Baseline vs Actual ({baselineSummary.baselineCount}/{chartActivities.length} tasks)
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      baselineSummary.projectFinishSlip > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : baselineSummary.projectFinishSlip < 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Finish{' '}
                    {baselineSummary.projectFinishSlip > 0
                      ? `+${baselineSummary.projectFinishSlip}d late`
                      : baselineSummary.projectFinishSlip < 0
                        ? `${baselineSummary.projectFinishSlip}d early`
                        : 'on plan'}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-rose-700 dark:text-rose-400">
                    Delayed: {baselineSummary.delayedCount}
                    {baselineSummary.maxDelayDays > 0 ? ` (max +${baselineSummary.maxDelayDays}d)` : ''}
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Ahead: {baselineSummary.aheadCount}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    On plan: {baselineSummary.onTrackCount}
                  </span>
                </div>
              ) : (
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  No baseline snapshot saved yet. Lock the current planned schedule to compare future delays and early gains.
                </div>
              )}

              {onUpdateActivities && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSaveBaseline}
                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {baselineSummary.hasBaseline ? 'Update Baseline' : 'Save Current as Baseline'}
                  </button>
                  {baselineSummary.hasBaseline && (
                    <button
                      type="button"
                      onClick={handleClearBaseline}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            ref={ganttScrollRef}
            className={`w-full scroll-smooth ${zoomLevel === 0 ? 'overflow-x-auto md:overflow-x-hidden' : 'overflow-x-auto'}`}
          >
            <div style={ganttCanvasStyle} className={`flex flex-col ${zoomLevel === 0 ? 'min-w-[640px] md:min-w-0' : ''}`}>
              {/* Timeline Axis Header */}
              <div className="flex items-stretch bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                <div className="sticky left-0 z-30 w-56 md:w-64 shrink-0 px-3 py-2.5 border-r border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>Activity · Pred / Succ</span>
                  <span>Dur</span>
                </div>
                <div className="flex-1 min-w-0 relative h-12">
                  {timelineTicks.map(tick => (
                    <div
                      key={tick}
                      className="absolute top-0 bottom-0 border-l border-slate-200 dark:border-slate-700/80 flex flex-col justify-between pl-1.5 py-1 pointer-events-none"
                      style={{ left: `${getRelativePosition(tick)}%` }}
                    >
                      <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        Day {tick}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {formatOffsetDate(tick)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Synchronized Split Body: Sticky Left Activity Column + Right Timeline Track with SVG Links */}
              {filteredActivities.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No activities match your current filter.
                </div>
              ) : (
                <div className="flex items-stretch w-full">
                  {/* Sticky Left Column */}
                  <div className="sticky left-0 z-30 w-56 md:w-64 shrink-0 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredActivities.map((item, itemIdx) => {
                      const duration = item.duration || 0;
                      const isCritical = Boolean(item.critical);
                      const isMilestone = duration === 0;
                      const isActive = activeActivityId === item.id;
                      const isPred = relatedPredIds.has(item.id);
                      const isSucc = relatedSuccIds.has(item.id);
                      const predsList = predecessorsById.get(item.id) || [];
                      const succsList = successorsById.get(item.id) || [];
                      const hasItemBaseline = item.baselineEst !== undefined && item.baselineEft !== undefined;
                      const finishVar = hasItemBaseline ? (item.eft || 0) - (item.baselineEft || 0) : 0;
                      const startVar = hasItemBaseline ? (item.est || 0) - (item.baselineEst || 0) : 0;
                      const varDays = finishVar !== 0 ? finishVar : startVar;

                      return (
                        <button
                          key={`gantt-label-${item.id}-${itemIdx}`}
                          type="button"
                          onMouseEnter={() => setActiveActivityId(item.id)}
                          onMouseLeave={() => setActiveActivityId(prev => (prev === item.id ? null : prev))}
                          onFocus={() => setActiveActivityId(item.id)}
                          onBlur={() => setActiveActivityId(prev => (prev === item.id ? null : prev))}
                          onClick={() => (isLinkMode ? handleLinkClick(item.id) : onSelectActivity?.(item.id))}
                          title={isLinkMode ? (linkSourceId ? `Link ${linkSourceId} → ${item.id}` : `Select ${item.id} as predecessor`) : (onSelectActivity ? `Edit activity ${item.id}: ${item.name}` : item.name)}
                          style={{ height: `${GANTT_ROW_HEIGHT}px` }}
                          className={`w-full px-2.5 text-left flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                            isLinkMode || onSelectActivity ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            linkSourceId === item.id
                              ? 'bg-blue-100/90 dark:bg-blue-950/60 ring-1 ring-inset ring-blue-500'
                              : isActive
                                ? 'bg-blue-50 dark:bg-slate-800'
                              : isPred
                                ? 'bg-amber-50/80 dark:bg-amber-950/30'
                                : isSucc
                                  ? 'bg-emerald-50/75 dark:bg-emerald-950/25'
                                  : isCritical
                                    ? 'bg-rose-50/60 dark:bg-slate-900'
                                    : 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span
                              className={`min-w-[26px] h-6 px-1 inline-flex items-center justify-center font-mono tabular-nums font-bold text-[10px] rounded-md shrink-0 mt-0.5 ${
                                isCritical
                                  ? 'bg-rose-600 text-white'
                                  : isMilestone
                                    ? 'bg-indigo-600 text-white'
                                    : isPred
                                      ? 'bg-amber-600 text-white'
                                      : isSucc
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {item.id}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                                {item.name}
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1">
                                <span className={predsList.length > 0 && isActive ? 'text-amber-700 dark:text-amber-300 font-semibold' : ''}>
                                  P:{predsList.length > 0 ? predsList.map(p => p.id).join(',') : '—'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className={succsList.length > 0 && isActive ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : ''}>
                                  S:{succsList.length > 0 ? succsList.map(s => s.id).join(',') : '—'}
                                </span>
                              </div>
                              {isBaselineActive && hasItemBaseline && (
                                <div
                                  className={`text-[10px] font-mono tabular-nums truncate mt-0.5 font-medium ${
                                    varDays > 0
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : varDays < 0
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {varDays > 0 ? `+${varDays}d late` : varDays < 0 ? `${varDays}d early` : 'On plan'}
                                </div>
                              )}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-mono tabular-nums font-semibold shrink-0 ${
                              isCritical
                                ? 'text-rose-700 dark:text-rose-400'
                                : isMilestone
                                  ? 'text-indigo-700 dark:text-indigo-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isMilestone ? '0d' : `${duration}d`}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Timeline Track Column + SVG Dependency Arrow Overlay */}
                  <div ref={ganttTrackRef} className="flex-1 min-w-0 relative">
                    {/* Layer 0: Row Background Tints & Horizontal Dividers (strictly behind arrows) */}
                    <div className="absolute inset-0 pointer-events-none z-0 divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredActivities.map((item, itemIdx) => {
                        const isCritical = Boolean(item.critical);
                        const isActive = activeActivityId === item.id;
                        const isPred = relatedPredIds.has(item.id);
                        const isSucc = relatedSuccIds.has(item.id);
                        return (
                          <div
                            key={`gantt-bg-${item.id}-${itemIdx}`}
                            style={{ height: `${GANTT_ROW_HEIGHT}px` }}
                            className={`w-full transition-colors ${
                              isActive
                                ? 'bg-blue-50/75 dark:bg-blue-950/30'
                                : isPred
                                  ? 'bg-amber-50/70 dark:bg-amber-950/25'
                                  : isSucc
                                    ? 'bg-emerald-50/65 dark:bg-emerald-950/25'
                                    : isCritical
                                      ? 'bg-rose-50/45 dark:bg-rose-950/15'
                                      : 'bg-transparent'
                            }`}
                          />
                        );
                      })}
                    </div>

                    {/* Layer 1: Vertical Grid Guides */}
                    <div className="absolute inset-0 pointer-events-none z-0">
                      {timelineTicks.map(tick => (
                        <div
                          key={`guide-${tick}`}
                          className="absolute top-0 bottom-0 border-l border-slate-100 dark:border-slate-800"
                          style={{ left: `${getRelativePosition(tick)}%` }}
                        />
                      ))}
                    </div>

                    {/* Layer 2: Stacked Activity Bars (transparent row wrapper so arrows stay crisp) */}
                    <div className="relative z-10">
                      {filteredActivities.map((item, itemIdx) => {
                        const est = item.est || 0;
                        const duration = item.duration || 0;
                        const eft = item.eft || 0;
                        const float = item.float || 0;
                        const isCritical = Boolean(item.critical);
                        const isMilestone = duration === 0;
                        const isPred = relatedPredIds.has(item.id);
                        const isSucc = relatedSuccIds.has(item.id);

                        const startPct = getRelativePosition(est);
                        const durPct = getRelativePosition(duration);
                        const floatPct = getRelativePosition(float);
                        const minBarPx = zoomLevel === 0 ? 6 : 12;

                        const hasItemBaseline = isBaselineActive && item.baselineEst !== undefined && item.baselineEft !== undefined;
                        const bEst = item.baselineEst ?? 0;
                        const bEft = item.baselineEft ?? 0;
                        const bDur = Math.max(0, bEft - bEst);
                        const bStartPct = getRelativePosition(bEst);
                        const bDurPct = getRelativePosition(bDur);
                        const finishVar = hasItemBaseline ? eft - bEft : 0;

                        return (
                          <div
                            key={`gantt-track-${item.id}-${itemIdx}`}
                            onMouseEnter={() => setActiveActivityId(item.id)}
                            onMouseLeave={() => setActiveActivityId(prev => (prev === item.id ? null : prev))}
                            style={{ height: `${GANTT_ROW_HEIGHT}px` }}
                            className={`relative flex ${isBaselineActive ? 'items-start pt-[10px]' : 'items-center'}`}
                          >
                            {isMilestone ? (
                              <>
                                <div
                                  className="absolute flex items-center gap-1.5"
                                  style={{
                                    left: `${startPct}%`,
                                    top: isBaselineActive ? '16px' : undefined,
                                    transform: 'translateX(-7px)'
                                  }}
                                >
                                  <div
                                    tabIndex={0}
                                    onFocus={() => setActiveActivityId(item.id)}
                                    onBlur={() => setActiveActivityId(prev => (prev === item.id ? null : prev))}
                                    onClick={() => (isLinkMode ? handleLinkClick(item.id) : onSelectActivity?.(item.id))}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        if (isLinkMode) handleLinkClick(item.id);
                                        else onSelectActivity?.(item.id);
                                      }
                                    }}
                                    role={isLinkMode || onSelectActivity ? 'button' : 'img'}
                                    aria-label={`Milestone ${item.id}: ${item.name} on ${item.start || formatOffsetDate(est)}`}
                                    className={`w-3.5 h-3.5 rotate-45 border-2 border-white dark:border-slate-900 shadow-xs shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                      isLinkMode || onSelectActivity ? 'cursor-pointer' : 'cursor-default'
                                    } ${
                                      linkSourceId === item.id
                                        ? 'bg-blue-700 ring-2 ring-amber-500'
                                        : isCritical
                                          ? 'bg-rose-600'
                                          : isPred
                                            ? 'bg-amber-600'
                                            : isSucc
                                              ? 'bg-emerald-600'
                                              : 'bg-indigo-600'
                                    }`}
                                  />
                                  {showDatesOnBars && (
                                    <span className="text-[10px] font-mono tabular-nums font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap bg-white/90 dark:bg-slate-900/90 px-1 rounded">
                                      {item.id} · {item.start || formatOffsetDate(est)}
                                    </span>
                                  )}
                                </div>

                                {hasItemBaseline && (
                                  <>
                                    {finishVar !== 0 && (
                                      <div
                                        aria-hidden="true"
                                        className={`absolute h-[2px] ${
                                          finishVar > 0 ? 'bg-rose-500' : 'bg-emerald-500'
                                        }`}
                                        style={{
                                          left: `${Math.min(bStartPct, startPct)}%`,
                                          width: `${Math.abs(startPct - bStartPct)}%`,
                                          top: '48px'
                                        }}
                                      />
                                    )}
                                    <div
                                      aria-hidden="true"
                                      title={`Baseline milestone: Day ${bEst}`}
                                      className="absolute w-3 h-3 rotate-45 border-2 border-slate-500 dark:border-slate-400 bg-white dark:bg-slate-900 pointer-events-none"
                                      style={{
                                        left: `${bStartPct}%`,
                                        top: '43px',
                                        transform: 'translateX(-6px)'
                                      }}
                                    />
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                <div
                                  tabIndex={0}
                                  onFocus={() => setActiveActivityId(item.id)}
                                  onBlur={() => setActiveActivityId(prev => (prev === item.id ? null : prev))}
                                  onClick={() => (isLinkMode ? handleLinkClick(item.id) : onSelectActivity?.(item.id))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      if (isLinkMode) handleLinkClick(item.id);
                                      else onSelectActivity?.(item.id);
                                    }
                                  }}
                                  role={isLinkMode || onSelectActivity ? 'button' : 'img'}
                                  aria-label={`${item.id} ${item.name}, ${duration} days, from Day ${est} to Day ${eft}, float ${float} days${isCritical ? ', critical path' : ''}${hasItemBaseline ? `, baseline Day ${bEst} to Day ${bEft}, variance ${finishVar > 0 ? `+${finishVar}` : finishVar} days` : ''}`}
                                  className={`absolute ${isBaselineActive ? 'h-[26px]' : 'h-7'} rounded-md flex items-center px-1.5 gap-1.5 transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-500 ${
                                    isLinkMode || onSelectActivity ? 'cursor-pointer' : 'cursor-default'
                                  } ${
                                    linkSourceId === item.id
                                      ? 'ring-2 ring-offset-1 ring-amber-500 bg-blue-700 text-white'
                                      : isCritical
                                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                                        : isPred
                                          ? 'bg-amber-600 text-white'
                                          : isSucc
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-blue-600 text-white hover:bg-blue-700'
                                  }`}
                                  style={{
                                    left: `${startPct}%`,
                                    width: `max(${minBarPx}px, ${durPct}%)`
                                  }}
                                >
                                  <span className="text-[10px] font-semibold truncate">
                                    {item.name}
                                  </span>
                                  {showDatesOnBars && durPct >= 8 && (
                                    <span className="text-[10px] font-mono tabular-nums text-white/85 whitespace-nowrap shrink-0 hidden sm:inline">
                                      {duration}d
                                    </span>
                                  )}
                                </div>

                                {showFloatBars && float > 0 && (
                                  <div
                                    className="absolute h-5 border-y border-r border-dashed border-amber-500/80 dark:border-amber-400/70 bg-amber-500/10 dark:bg-amber-500/15 rounded-r-md flex items-center justify-end pr-1 pointer-events-none"
                                    style={{
                                      left: `${getRelativePosition(eft)}%`,
                                      width: `${Math.min(floatPct, 100 - getRelativePosition(eft))}%`,
                                      top: isBaselineActive ? '13px' : undefined
                                    }}
                                    aria-hidden="true"
                                  >
                                    {floatPct > 4 && (
                                      <span className="text-[9px] font-mono tabular-nums font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap">
                                        +{float}d
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* Baseline Track: planned ghost bar + delay/gain variance connector */}
                                {hasItemBaseline && (
                                  <>
                                    <div
                                      aria-hidden="true"
                                      title={`Planned Baseline: Day ${bEst} – Day ${bEft} (${bDur}d)`}
                                      className="absolute h-2.5 rounded-sm bg-slate-300/90 dark:bg-slate-600/80 border border-slate-400/80 dark:border-slate-500 pointer-events-none"
                                      style={{
                                        left: `${bStartPct}%`,
                                        width: `max(${minBarPx}px, ${bDurPct}%)`,
                                        top: '44px'
                                      }}
                                    />
                                    {finishVar > 0 && (
                                      <div
                                        aria-hidden="true"
                                        title={`Finish delay: +${finishVar}d behind baseline`}
                                        className="absolute h-2.5 rounded-r-sm bg-rose-500/35 dark:bg-rose-500/40 border border-rose-600 dark:border-rose-400 pointer-events-none flex items-center"
                                        style={{
                                          left: `${getRelativePosition(bEft)}%`,
                                          width: `max(3px, ${getRelativePosition(eft - bEft)}%)`,
                                          top: '44px'
                                        }}
                                      >
                                        <span className="text-[9px] font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap pl-[calc(100%+4px)]">
                                          +{finishVar}d
                                        </span>
                                      </div>
                                    )}
                                    {finishVar < 0 && (
                                      <div
                                        aria-hidden="true"
                                        title={`Ahead of baseline by ${Math.abs(finishVar)}d`}
                                        className="absolute h-2.5 rounded-r-sm bg-emerald-500/30 dark:bg-emerald-500/35 border border-dashed border-emerald-600 dark:border-emerald-400 pointer-events-none flex items-center"
                                        style={{
                                          left: `${getRelativePosition(eft)}%`,
                                          width: `max(3px, ${getRelativePosition(bEft - eft)}%)`,
                                          top: '44px'
                                        }}
                                      >
                                        <span className="text-[9px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap pl-[calc(100%+4px)]">
                                          {finishVar}d
                                        </span>
                                      </div>
                                    )}
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Layer 3: Razor-Sharp Orthogonal SVG Dependency Arrows Overlay (above row tints & crisp over bar seams) */}
                    {showDependencyLinks && dependencyEdges.length > 0 && (
                      <svg
                        className="absolute inset-0 w-full h-full pointer-events-none z-20 overflow-visible"
                        viewBox={`0 0 ${trackWidthPx} ${filteredActivities.length * GANTT_ROW_HEIGHT}`}
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <defs>
                          <marker id="cpm-arrow-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
                            <path d="M 0 1.2 L 9 5 L 0 8.8 z" className="fill-slate-600 dark:fill-slate-300" />
                          </marker>
                          <marker id="cpm-arrow-rose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#e11d48" />
                          </marker>
                          <marker id="cpm-arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto">
                            <path d="M 0 1 L 9.2 5 L 0 9 z" fill="#d97706" />
                          </marker>
                          <marker id="cpm-arrow-emerald" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto">
                            <path d="M 0 1 L 9.2 5 L 0 9 z" fill="#059669" />
                          </marker>
                          <marker id="cpm-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto">
                            <path d="M 0 1 L 9.2 5 L 0 9 z" fill="#2563eb" />
                          </marker>
                        </defs>
                        {dependencyEdges.map(edge => {
                          const hasSelection = Boolean(activeActivityId);
                          let stroke = edge.isCriticalLink ? '#e11d48' : '';
                          let strokeClass = edge.isCriticalLink ? '' : 'stroke-slate-600 dark:stroke-slate-300';
                          let dotFillClass = edge.isCriticalLink ? '' : 'fill-slate-600 dark:fill-slate-300';
                          let strokeWidth = edge.isCriticalLink ? 2.2 : 1.75;
                          let opacity = hasSelection ? 0.18 : (edge.isCriticalLink ? 0.95 : 0.85);
                          let markerEnd = edge.isCriticalLink ? 'url(#cpm-arrow-rose)' : 'url(#cpm-arrow-slate)';
                          const isHighlightedEdge = edge.relation !== 'neutral';

                          if (edge.relation === 'incoming') {
                            stroke = '#d97706';
                            strokeClass = '';
                            dotFillClass = '';
                            strokeWidth = 2.75;
                            opacity = 1;
                            markerEnd = 'url(#cpm-arrow-amber)';
                          } else if (edge.relation === 'outgoing') {
                            stroke = '#059669';
                            strokeClass = '';
                            dotFillClass = '';
                            strokeWidth = 2.75;
                            opacity = 1;
                            markerEnd = 'url(#cpm-arrow-emerald)';
                          }

                          const linkLabel = `${edge.depType}${edge.lag ? `+${edge.lag}d` : ''}`;
                          const labelW = Math.max(28, linkLabel.length * 6.5 + 10);

                          const isSelectedEdge =
                            selectedEdge?.fromId === edge.fromId && selectedEdge?.toId === edge.toId;
                          if (isSelectedEdge) {
                            stroke = '#2563eb';
                            strokeClass = '';
                            dotFillClass = '';
                            strokeWidth = 3;
                            opacity = 1;
                            markerEnd = 'url(#cpm-arrow-blue)';
                          }

                          return (
                            <g key={edge.key} opacity={opacity}>
                              {/* Invisible wide hit path so users can click any arrow directly to edit or delete */}
                              {onUpdateActivities && (
                                <path
                                  d={edge.d}
                                  fill="none"
                                  stroke="transparent"
                                  strokeWidth={14}
                                  pointerEvents="stroke"
                                  className="cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsLinkMode(false);
                                    setLinkSourceId(null);
                                    const dt = edge.depType === 'SS' || edge.depType === 'FF' || edge.depType === 'SF' ? edge.depType : 'FS';
                                    setSelectedEdge({ fromId: edge.fromId, toId: edge.toId, depType: dt, lag: edge.lag });
                                  }}
                                >
                                  <title>{`${edge.fromId} → ${edge.toId} (${linkLabel}) — click to edit or remove`}</title>
                                </path>
                              )}
                              {/* Contrast halo so lines stay crisp across gridlines and colored bars */}
                              <path
                                d={edge.d}
                                fill="none"
                                stroke={isHighlightedEdge || isSelectedEdge ? '#ffffff' : 'rgba(255,255,255,0.8)'}
                                strokeWidth={strokeWidth + (isHighlightedEdge || isSelectedEdge ? 2.6 : 1.8)}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                className="dark:stroke-slate-900 pointer-events-none"
                              />
                              <path
                                d={edge.d}
                                fill="none"
                                stroke={stroke || undefined}
                                className={strokeClass}
                                strokeWidth={strokeWidth}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                markerEnd={markerEnd}
                              />
                              {/* Anchor dot at link origin */}
                              <circle
                                cx={edge.startX}
                                cy={edge.startY}
                                r={isHighlightedEdge ? 3.5 : 2.6}
                                fill={stroke || undefined}
                                stroke="#ffffff"
                                strokeWidth={1.1}
                                className={`${dotFillClass} dark:stroke-slate-900`}
                              />
                              {/* Link type + lag badge shown cleanly on focused/hovered incoming & outgoing chains */}
                              {isHighlightedEdge && (
                                <g transform={`translate(${edge.labelX}, ${edge.labelY})`}>
                                  <rect
                                    x={-labelW / 2}
                                    y={-8}
                                    width={labelW}
                                    height={16}
                                    rx={4}
                                    fill={stroke}
                                    stroke="#ffffff"
                                    strokeWidth={1}
                                  />
                                  <text
                                    x={0}
                                    y={3.2}
                                    textAnchor="middle"
                                    fill="#ffffff"
                                    fontSize="9"
                                    fontWeight="700"
                                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                  >
                                    {linkLabel}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stable Inspector Bar + Legend */}
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-rose-600 inline-block" aria-hidden="true" />
                Critical Path (0d float)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
                Standard
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-indigo-600 inline-block" aria-hidden="true" />
                Milestone
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-2.5 border-y border-r border-dashed border-amber-500 bg-amber-500/15 rounded-r-xs inline-block" aria-hidden="true" />
                Float Buffer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-amber-600 inline-block" aria-hidden="true" />
                Predecessor Link
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                Successor Link
              </span>
              {showBaselineVariance && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-2 rounded-xs bg-slate-300 dark:bg-slate-600 border border-slate-400 dark:border-slate-500 inline-block" aria-hidden="true" />
                    Planned Baseline
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-2 rounded-xs bg-rose-500/35 border border-rose-600 inline-block" aria-hidden="true" />
                    Delay Slip (+d)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-2 rounded-xs bg-emerald-500/30 border border-dashed border-emerald-600 inline-block" aria-hidden="true" />
                    Early Gain (-d)
                  </span>
                </>
              )}
            </div>

            <div className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 min-h-[20px]">
              {activeActivity ? (() => {
                const preds = predecessorsById.get(activeActivity.id) || [];
                const succs = successorsById.get(activeActivity.id) || [];
                const hasActBaseline = activeActivity.baselineEst !== undefined && activeActivity.baselineEft !== undefined;
                const finishVar = hasActBaseline ? (activeActivity.eft || 0) - (activeActivity.baselineEft || 0) : 0;
                return (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      <strong className="text-slate-900 dark:text-white">{activeActivity.id}</strong>: {activeActivity.name}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span>
                      {activeActivity.start} → {activeActivity.finish}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span>
                      ES D{activeActivity.est ?? 0} / EF D{activeActivity.eft ?? 0} · LS D{activeActivity.lst ?? 0} / LF D{activeActivity.lft ?? 0} ·{' '}
                      <strong className={activeActivity.critical ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}>
                        Float {activeActivity.float ?? 0}d
                      </strong>
                    </span>
                    {hasActBaseline && (
                      <>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className={finishVar > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : finishVar < 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
                          Baseline D{activeActivity.baselineEst}–D{activeActivity.baselineEft} ({finishVar > 0 ? `+${finishVar}d late` : finishVar < 0 ? `${finishVar}d early` : 'on plan'})
                        </span>
                      </>
                    )}
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-300">
                      Pred: {preds.length > 0 ? preds.map(p => `${p.id} (${p.depType}${p.lag ? `+${p.lag}d` : ''})`).join(', ') : 'None'}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Succ: {succs.length > 0 ? succs.map(s => `${s.id} (${s.depType}${s.lag ? `+${s.lag}d` : ''})`).join(', ') : 'None'}
                    </span>
                  </div>
                );
              })() : (
                <span className="font-sans text-slate-500 dark:text-slate-400">
                  Hover or focus any task to highlight its predecessor links (amber), successor links (emerald), and exact Early/Late schedule bounds.
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NETWORK DIAGRAM (AON) */}
      {activeTab === 'network' && (
        <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-50/70 dark:bg-slate-900/50">
          <div ref={networkScrollRef} className="w-full overflow-x-auto scroll-smooth p-5">
            {networkLevels.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                No activities match your current filter.
              </div>
            ) : (
              <div className="flex items-start gap-8 w-max min-w-full">
                {networkLevels.map((lvl, lvlIdx) => (
                  <div key={lvl.level} className="w-[260px] shrink-0 flex flex-col gap-4">
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>Stage {lvl.level + 1} · {lvl.nodes.length} {lvl.nodes.length === 1 ? 'task' : 'tasks'}</span>
                      {lvlIdx < networkLevels.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex flex-col gap-4">
                      {lvl.nodes.map((node, nodeIdx) => {
                        const isCritical = Boolean(node.critical);
                        const float = node.float || 0;
                        const isActive = activeActivityId === node.id;
                        const isPred = relatedPredIds.has(node.id);
                        const isSucc = relatedSuccIds.has(node.id);

                        return (
                          <button
                            key={`net-${node.id}-${nodeIdx}`}
                            type="button"
                            onMouseEnter={() => setActiveActivityId(node.id)}
                            onMouseLeave={() => setActiveActivityId(prev => (prev === node.id ? null : prev))}
                            onFocus={() => setActiveActivityId(node.id)}
                            onBlur={() => setActiveActivityId(prev => (prev === node.id ? null : prev))}
                            onClick={() => onSelectActivity?.(node.id)}
                            aria-label={`Activity ${node.id}: ${node.name}, duration ${node.duration} days, early start ${node.est ?? 0}, early finish ${node.eft ?? 0}, total float ${float} days${isCritical ? ', critical path' : ''}`}
                            className={`w-full text-left rounded-xl overflow-hidden border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                              onSelectActivity ? 'cursor-pointer' : 'cursor-default'
                            } bg-white dark:bg-slate-900 ${
                              isActive
                                ? 'border-blue-500 ring-2 ring-blue-500/30'
                                : isPred
                                  ? 'border-amber-500 ring-2 ring-amber-400/40'
                                  : isSucc
                                    ? 'border-emerald-500 ring-2 ring-emerald-400/40'
                                    : isCritical
                                      ? 'border-rose-400 dark:border-rose-600'
                                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            {/* Top ES | DUR | EF */}
                            <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-mono tabular-nums text-center">
                              <div className="py-1.5 text-slate-600 dark:text-slate-300" title="Early Start (Day)">
                                <span className="text-slate-400 mr-1">ES</span>
                                <span className="font-semibold text-slate-900 dark:text-white">{node.est ?? 0}</span>
                              </div>
                              <div className="py-1.5 font-semibold text-blue-700 dark:text-blue-400" title="Duration (Days)">
                                {node.duration}d
                              </div>
                              <div className="py-1.5 text-slate-600 dark:text-slate-300" title="Early Finish (Day)">
                                <span className="text-slate-400 mr-1">EF</span>
                                <span className="font-semibold text-slate-900 dark:text-white">{node.eft ?? 0}</span>
                              </div>
                            </div>

                            {/* Center ID + Title + Relation Metadata */}
                            <div className="px-3 py-2.5 space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span
                                  className={`font-mono tabular-nums font-bold ${
                                    isCritical ? 'text-rose-600 dark:text-rose-400' : 'text-blue-700 dark:text-blue-400'
                                  }`}
                                >
                                  {node.id}
                                </span>
                                <span
                                  className={`text-[11px] font-medium ${
                                    isCritical
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : isPred
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : isSucc
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {isCritical ? 'Critical' : isPred ? 'Predecessor' : isSucc ? 'Successor' : 'Standard'}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                                {node.name}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-0.5">
                                {node.predecessors
                                  ? `From: ${node.predecessors} (${node.depType || 'FS'}${node.lag ? `+${node.lag}d` : ''})`
                                  : 'Start node'}
                              </div>
                            </div>

                            {/* Bottom LS | FLOAT | LF */}
                            <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-700 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 text-[11px] font-mono tabular-nums text-center">
                              <div className="py-1.5 text-slate-600 dark:text-slate-300" title="Late Start (Day)">
                                <span className="text-slate-400 mr-1">LS</span>
                                {node.lst ?? 0}
                              </div>
                              <div
                                className={`py-1.5 font-semibold ${
                                  isCritical
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : float < 15
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-slate-600 dark:text-slate-300'
                                }`}
                                title="Total Float (Days)"
                              >
                                TF {float}d
                              </div>
                              <div className="py-1.5 text-slate-600 dark:text-slate-300" title="Late Finish (Day)">
                                <span className="text-slate-400 mr-1">LF</span>
                                {node.lft ?? 0}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border-2 border-rose-500 inline-block" aria-hidden="true" />
                Critical Task
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border-2 border-amber-500 inline-block" aria-hidden="true" />
                Predecessor (on focus)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border-2 border-emerald-500 inline-block" aria-hidden="true" />
                Successor (on focus)
              </span>
            </div>
            <span>Activity-on-Node (6-box CPM layout) · Click any node to edit in Activity Table</span>
          </div>
        </div>
      )}
    </div>
  );
}
