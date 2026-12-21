import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Building, 
  MapPin, 
  DollarSign, 
  Clock, 
  TrendingUp, 
  TrendingDown,
  Image as ImageIcon, 
  Upload, 
  Trash2, 
  Activity,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  FileText,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  CreditCard,
  Calendar,
  ExternalLink,
  Info,
  PieChart as PieChartIcon,
  BarChart3,
  BarChart2,
  Bell,
  Settings,
  Printer,
  Plus,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  X,
  LayoutGrid
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  PieChart, 
  Cell,
  LineChart,
  Line,
  LabelList
} from 'recharts';
import { Project, LinearData, formatAccounting, User, ProjectLifecycleStatus, isProjectClosed, isMasterAdminOnly } from '../types';
import CircularGauge from './CircularGauge';
import BillSummaryPriceAdjChart from './BillSummaryPriceAdjChart';
import DlpDefectModal from './DlpDefectModal';
import { DefectLiabilityManagementPanel } from './DefectLiabilityManagementPanel';
import MonthlyWindowReminderModal from './MonthlyWindowReminderModal';
import ProjectLifecycleStatusDropdown from './ProjectLifecycleStatusDropdown';
import { buildKpiHierarchy, getIntegratedKpiAllocated, parseStation } from '../data/defaultProject';
import { calculateProjectEvm } from '../lib/evmCalculations';
import { getProjectDlpInfo, calculateCappedElapsedTimePct } from '../lib/dlpUtils';
import { getRevisedCompletionDate } from '../lib/dateUtils';
import { getMonthlyReminderWindow } from '../lib/monthlyReminderWindow';
import { resolveCurrentMonthKey, getLastActualProgress, isSameMonth, sortProgressPlanHistoryDescending } from '../lib/monthlySync';
import { downloadMonthlyActivitiesSummaryPdf, resolveTargetMonthYYYYMM, formatMonthDisplayLabel } from '../lib/monthlyActivitiesPdfGenerator';
import { getBondEvaluation } from '../lib/bondUtils';
import { UpcomingMilestonesBanner } from './UpcomingMilestonesBanner';
import { getUpcomingMilestoneDeadlines } from '../lib/upcomingMilestones';

export { sortProgressPlanHistoryDescending };

interface DashboardViewProps {
  project: Project;
  allProjects?: Project[];
  currentUserObj?: User;
  onSelectProject?: (id: string) => void;
  onSetPhysical: (val: number) => void;
  onUploadImage: (fileData: string) => void;
  onUploadImages?: (filesData: string[]) => void;
  onRemoveImage: (idx: number) => void;
  onClearImages: () => void;
  onProjectUpdate?: (fields: Partial<Project>, sectionName: string) => void;
  onSwitchTab?: (tabId: string) => void;
  onDeleteProject?: (id: string) => void;
  onUpdateProjectStatus?: (id: string, status: ProjectLifecycleStatus) => void;
}

export default function DashboardView({
  project,
  allProjects = [],
  currentUserObj,
  onSelectProject,
  onSetPhysical,
  onUploadImage,
  onUploadImages,
  onRemoveImage,
  onClearImages,
  onProjectUpdate,
  onSwitchTab,
  onDeleteProject,
  onUpdateProjectStatus
}: DashboardViewProps) {
  const [selectedRowMetric, setSelectedRowMetric] = useState(
    (project.rowMetrics && project.rowMetrics[4] ? project.rowMetrics[4].name : null) || project.rowMetrics?.[0]?.name || 'ROW Obstruction free Section'
  );
  const [selectedQtyItem, setSelectedQtyItem] = useState(
    (project.quantities && project.quantities[8] ? project.quantities[8].name : null) || project.quantities?.[0]?.name || 'Asphalt Concrete (Km)'
  );
  const [selectedMonthSource, setSelectedMonthSource] = useState<string>('current');
  const [selectedQuarterSource, setSelectedQuarterSource] = useState<string>('current');
  const [selectedEfySource, setSelectedEfySource] = useState<string>('current');
  const [selectedCumulativeSource, setSelectedCumulativeSource] = useState<string>('current');
  const [physicalInput, setPhysicalInput] = useState(project.physicalProgress.toString());
  const [progressError, setProgressError] = useState<string | null>(null);
  const [progressSuccess, setProgressSuccess] = useState<string | null>(null);
  const [dashboardRoadType, setDashboardRoadType] = useState<'combined' | 'main' | 'spur'>('combined');
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(false);
  const [imageLoadError, setImageLoadError] = useState<boolean>(false);
  const [isDraggingGallery, setIsDraggingGallery] = useState<boolean>(false);
  const [isUploadingImages, setIsUploadingImages] = useState<boolean>(false);
  const [galleryNotice, setGalleryNotice] = useState<string | null>(null);
  const [failedImageKeys, setFailedImageKeys] = useState<Record<string, boolean>>({});
  const [lightboxShowGrid, setLightboxShowGrid] = useState<boolean>(false);
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement | null>(null);

  const galleryImages = useMemo(() => {
    const rawList = Array.isArray(project.images) ? project.images : [];
    const normalized: { src: string; originalIndex: number; uid: string }[] = [];
    rawList.forEach((img, originalIndex) => {
      const rawSrc =
        typeof img === 'string'
          ? img
          : (img as { url?: string; dataUrl?: string } | null)?.url ||
            (img as { url?: string; dataUrl?: string } | null)?.dataUrl ||
            '';
      const cleaned = typeof rawSrc === 'string' ? rawSrc.trim() : '';
      if (cleaned.length > 0) {
        normalized.push({
          src: cleaned,
          originalIndex,
          uid: `${originalIndex}-${cleaned.length}-${cleaned.slice(-20)}`
        });
      }
    });
    return normalized;
  }, [project.images]);

  const latestImagesRef = useRef<string[]>([]);
  useEffect(() => {
    latestImagesRef.current = galleryImages.map((g) => g.src);
  }, [galleryImages]);

  useEffect(() => {
    setFailedImageKeys({});
    setGalleryNotice(null);
    setLightboxShowGrid(false);
  }, [project.id]);

  useEffect(() => {
    if (selectedImageIndex !== null && activeThumbRef.current) {
      try {
        activeThumbRef.current.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } catch {}
    }
  }, [selectedImageIndex]);

  const closeLightbox = useCallback(() => {
    setSelectedImageIndex(null);
    setZoomLevel(1);
    setImageLoadError(false);
    setLightboxShowGrid(false);
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    const el = lightboxRef.current;
    if (!el || typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Iframe or browser policy may restrict native fullscreen; portaled full-viewport overlay still remains active
    }
  }, []);

  useEffect(() => {
    if (selectedImageIndex !== null && !galleryImages[selectedImageIndex]) {
      if (galleryImages.length === 0) {
        closeLightbox();
      } else {
        setSelectedImageIndex(Math.min(selectedImageIndex, galleryImages.length - 1));
      }
    }
  }, [galleryImages, selectedImageIndex, closeLightbox]);

  useEffect(() => {
    setZoomLevel(1);
    setImageLoadError(false);
  }, [selectedImageIndex]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (selectedImageIndex === null || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!document.fullscreenElement) {
          closeLightbox();
        }
      } else if (e.key === 'ArrowLeft') {
        setSelectedImageIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      } else if (e.key === 'ArrowRight') {
        setSelectedImageIndex((prev) =>
          prev !== null && prev < galleryImages.length - 1 ? prev + 1 : prev
        );
      } else if (e.key === '+' || e.key === '=') {
        setZoomLevel((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedImageIndex, galleryImages.length, closeLightbox]);

  // Real-time automated countdown ticker (updates every second)
  const [currentTick, setCurrentTick] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTick(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // DLP Detail & Defect Logging Modal State
  const [isDlpDefectModalOpen, setIsDlpDefectModalOpen] = useState(false);
  const [dlpModalInitialTab, setDlpModalInitialTab] = useState<'list' | 'add' | 'edit' | 'settings'>('list');
  const [dlpModalDefectId, setDlpModalDefectId] = useState<string | null>(null);
  // Defect Liability Management panel under the DLP & Final Acceptance Status banner (visible when Open DLP Register is clicked)
  const [isDlpManagementExpanded, setIsDlpManagementExpanded] = useState(false);

  useEffect(() => {
    setIsDlpManagementExpanded(false);
  }, [project.id]);

  const openDlpModal = (tab: 'list' | 'add' | 'edit' | 'settings' = 'list', defectId: string | null = null) => {
    setDlpModalInitialTab(tab);
    setDlpModalDefectId(defectId);
    setIsDlpDefectModalOpen(true);
  };

  const currentMonthKey = resolveCurrentMonthKey(project);
  const lastActualInfo = getLastActualProgress(project.monthly, currentMonthKey);
  const isClosed = isProjectClosed(project.status);

  // Official Monthly Window Reminder Pop-Up (End of Month through Day 10 of next month)
  const monthlyWindowInfo = getMonthlyReminderWindow(currentTick);
  const [isMonthlyReminderOpen, setIsMonthlyReminderOpen] = useState<boolean>(false);

  const currentDayStamp = `${currentTick.getFullYear()}-${currentTick.getMonth()}-${currentTick.getDate()}`;
  const upcomingMilestoneDeadlines = useMemo(
    () => getUpcomingMilestoneDeadlines(project, currentTick, 30),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, currentDayStamp]
  );

  useEffect(() => {
    if (!monthlyWindowInfo.isWindowActive || isClosed) return;
    try {
      const dismissKey = `era_monthly_window_dismissed_${monthlyWindowInfo.monthKey}`;
      if (sessionStorage.getItem(dismissKey) !== 'true') {
        setIsMonthlyReminderOpen(true);
      }
    } catch {
      setIsMonthlyReminderOpen(true);
    }
  }, [monthlyWindowInfo.isWindowActive, monthlyWindowInfo.monthKey, isClosed]);

  const handleCloseMonthlyReminder = () => {
    try {
      sessionStorage.setItem(`era_monthly_window_dismissed_${monthlyWindowInfo.monthKey}`, 'true');
    } catch {
      // Ignore storage failures
    }
    setIsMonthlyReminderOpen(false);
  };

  // Inserting data on Project Progress gauge is allowed for:
  // - Supervision Consultant approver (consultant_approver)
  // - ERA editor (era_editor)
  // - ERA Approver (era_approver)
  // - PMO admin (pmo_admin)
  // Other users only view.
  const userRoleStr = String(currentUserObj?.role || '').toLowerCase().trim();
  const canEditProgressGauge = Boolean(
    currentUserObj && (
      userRoleStr === 'consultant_approver' ||
      userRoleStr === 'consultant approver' ||
      userRoleStr === 'supervision consultant approver' ||
      userRoleStr === 'era_editor' ||
      userRoleStr === 'era editor' ||
      userRoleStr === 'era_approver' ||
      userRoleStr === 'era approver' ||
      userRoleStr === 'approver' ||
      userRoleStr === 'pmo_admin' ||
      userRoleStr === 'pmo admin'
    )
  );

  // Synchronize local input state with project prop updates
  React.useEffect(() => {
    setPhysicalInput(project.physicalProgress.toString());
    setProgressError(null);
  }, [project.physicalProgress]);

  const handleApplyPhysical = () => {
    if (!canEditProgressGauge || isClosed) return;
    const val = parseFloat(physicalInput);
    if (isNaN(val)) return;

    if (lastActualInfo.lastValue !== null && val < lastActualInfo.lastValue) {
      const errMsg = `Project Progress (${val.toFixed(2)}%) must be greater than or equal to the last value in the Actual column (${lastActualInfo.lastValue.toFixed(2)}% for ${lastActualInfo.lastMonth || 'prior month'}) of the monthly cumulative table.`;
      setProgressError(errMsg);
      setProgressSuccess(null);
      return;
    }

    setProgressError(null);
    const monthExists = (project.monthly || []).some(m => isSameMonth(m.month, currentMonthKey));
    setProgressSuccess(
      monthExists
        ? `Updated ${currentMonthKey} Actual column to ${val.toFixed(2)}%`
        : `Added ${currentMonthKey} row with Actual = ${val.toFixed(2)}%`
    );
    setTimeout(() => setProgressSuccess(null), 4000);
    onSetPhysical(val);
  };

  // If the active project changes, reset other default selected dropdown states as well
  React.useEffect(() => {
    if (project.rowMetrics && project.rowMetrics.length > 4) {
      setSelectedRowMetric(project.rowMetrics[4]?.name || 'ROW Obstruction free Section');
    }
    if (project.quantities && project.quantities.length > 8) {
      setSelectedQtyItem(project.quantities[8]?.name || 'Asphalt Concrete (Km)');
    }

    setSelectedMonthSource('current');
    setSelectedQuarterSource('current');
    setSelectedEfySource('current');
    setSelectedCumulativeSource('current');
  }, [project.id]);

  // Calculates elapsed progress ratio (capped strictly at 100% when completed or duration reached)
  const getElapsedPercent = () => {
    return calculateCappedElapsedTimePct(project, currentTick);
  };

  const elapsed = getElapsedPercent();
  const ratio = isClosed ? 100 : (elapsed > 0 ? (project.physicalProgress / elapsed) * 100 : 0);

  // Integrated KPIs
  const integratedKpis = getIntegratedKpiAllocated(project);

  // Find bonds and guarantees that are expired or expiring in < 45 days (excluded for completed, closed, Recovered, or Returned bonds)
  const criticalBonds = (!isClosed && project.bonds) ? project.bonds.filter(b => getBondEvaluation(b, 45).hasWarning) : [];
  const hasCriticalBonds = !isClosed && criticalBonds.length > 0;

  const getKpiSubScore = (sscId: string): number => {
    let earned = 0;
    let max = 0;
    integratedKpis.forEach(k => {
      if (k.sscId === sscId && !k.naActive) {
        const val = k.type === 'yn' ? (k.alloc >= k.max ? k.max : 0) : k.alloc;
        earned += val * (k.itemWt / 100);
        max += k.max * (k.itemWt / 100);
      }
    });
    return max > 0 ? (earned / max) * 100 : -1;
  };

  const getKpiGoalScore = (goalId: string): number => {
    const hierarchy = buildKpiHierarchy(project.contractType || 'DBB', project);
    const goal = hierarchy.find(g => g.id === goalId);
    if (!goal) return 0;
    let earnedSum = 0;
    let maxSum = 0;
    goal.sscs.forEach(ssc => {
      const sscScore = getKpiSubScore(ssc.id);
      if (sscScore >= 0) {
        earnedSum += sscScore * (ssc.wt / 100);
        maxSum += 100 * (ssc.wt / 100);
      }
    });
    return maxSum > 0 ? (earnedSum / maxSum) * 100 : 0;
  };

  const kpiScores = {
    quality: getKpiGoalScore('G5'),
    design: getKpiGoalScore('G6'),
    claims: getKpiGoalScore('G7'),
    risk: getKpiGoalScore('G8'),
    esohs: getKpiGoalScore('G9'),
    row: getKpiGoalScore('G10'),
    stake: getKpiGoalScore('G11'),
    contract: getKpiGoalScore('G12')
  };

  // Cost Overrun % = ((Revised Contract amount - Original Contract amount) / (Original Contract amount)) * 100
  const origContractVal = project.contractAmountEtb || ((project.origAmount || 0) * 1_000_000) || (project.origAmount || 0);
  const revContractVal = project.revisedContractAmountEtb
    ? project.revisedContractAmountEtb
    : (origContractVal + ((project.variation || 0) > 10000 ? (project.variation || 0) : ((project.variation || 0) * 1_000_000)));

  const costOverrun = origContractVal > 0 
    ? ((revContractVal - origContractVal) / origContractVal) * 100 
    : 0;

  const timeOverrun = project.origDays > 0 ? (project.eotDays / project.origDays) * 100 : 0;

  // Immediate safe resolution of selected dropdowns (ensures zero delay/glitch on project switches or table edits)
  const availableRowMetrics = project.rowMetrics || [];
  const activeRowMetric = availableRowMetrics.some(m => m.name === selectedRowMetric)
    ? selectedRowMetric
    : ((availableRowMetrics[4]?.name) || availableRowMetrics[0]?.name || 'ROW Obstruction free Section');

  const availableQuantities = project.quantities || [];
  const activeQtyItem = availableQuantities.some(q => q.name === selectedQtyItem)
    ? selectedQtyItem
    : ((availableQuantities[8]?.name) || availableQuantities[0]?.name || 'Asphalt Concrete (Km)');

  // Charts mapping for Right-of-Way (ROW) Status
  const rowMetricObj = availableRowMetrics.find(m => m.name === activeRowMetric);
  const isMaterialMetric = activeRowMetric.toLowerCase().includes('material source');
  const isElectricPoleMetric = activeRowMetric.toLowerCase().includes('electric pole') || activeRowMetric.toLowerCase().includes('pole');
  const isNumericCompare = isMaterialMetric || isElectricPoleMetric || (rowMetricObj && (rowMetricObj.unit === 'No.' || rowMetricObj.unit === 'No' || rowMetricObj.unit === 'Poles' || rowMetricObj.unit === 'Units'));

  let rowChartData: any[];
  let rowBadgeSummary = '';
  let rowLegendSeries: { key: string; name: string; fill: string }[] = [];

  if (isMaterialMetric) {
    const matReq = availableRowMetrics.find(m => m.name === 'Material Source Requested (No)')?.value || 
                   availableRowMetrics.find(m => m.name.toLowerCase().includes('material') && m.name.toLowerCase().includes('request'))?.value || 0;
    const matHand = availableRowMetrics.find(m => m.name === 'Material Source Handedover (No)')?.value || 
                    availableRowMetrics.find(m => m.name.toLowerCase().includes('material') && (m.name.toLowerCase().includes('handed') || m.name.toLowerCase().includes('cleared')))?.value || 0;
    const matPending = Math.max(0, matReq - matHand);
    
    const reqKey = 'Material Source Requested (No)';
    const handKey = 'Material Source Handedover (No)';
    const pendKey = 'Material Source Pending (No)';

    rowChartData = [{
      name: '',
      [reqKey]: Number(matReq),
      [handKey]: Number(matHand),
      [pendKey]: Number(matPending)
    }];

    rowLegendSeries = [
      { key: reqKey, name: reqKey, fill: '#ef4444' },
      { key: handKey, name: handKey, fill: '#10b981' },
      { key: pendKey, name: pendKey, fill: '#f59e0b' }
    ];

    rowBadgeSummary = `Handed Over: ${matHand} / Requested: ${matReq} (${matReq > 0 ? ((matHand / matReq) * 100).toFixed(1) : 0}%)`;
  } else if (isElectricPoleMetric) {
    const poleReq = availableRowMetrics.find(m => m.name === 'Electric Pole Removal Requested (No)')?.value || 
                    availableRowMetrics.find(m => (m.name.toLowerCase().includes('pole') || m.name.toLowerCase().includes('electric')) && m.name.toLowerCase().includes('request'))?.value || 0;
    const poleHand = availableRowMetrics.find(m => m.name === 'Electric Pole Removal Handedover (No)')?.value || 
                     availableRowMetrics.find(m => (m.name.toLowerCase().includes('pole') || m.name.toLowerCase().includes('electric')) && (m.name.toLowerCase().includes('handed') || m.name.toLowerCase().includes('cleared')))?.value || 0;
    const polePending = Math.max(0, poleReq - poleHand);
    
    const reqKey = 'Electric Pole Removal Requested (No)';
    const handKey = 'Electric Pole Removal Handedover (No)';
    const pendKey = 'Electric Pole Removal Pending (No)';

    rowChartData = [{
      name: '',
      [reqKey]: Number(poleReq),
      [handKey]: Number(poleHand),
      [pendKey]: Number(polePending)
    }];

    rowLegendSeries = [
      { key: reqKey, name: reqKey, fill: '#ef4444' },
      { key: handKey, name: handKey, fill: '#10b981' },
      { key: pendKey, name: pendKey, fill: '#f59e0b' }
    ];

    rowBadgeSummary = `Removed: ${poleHand} / Requested: ${poleReq} (${poleReq > 0 ? ((poleHand / poleReq) * 100).toFixed(1) : 0}%)`;
  } else {
    const val = Number(rowMetricObj ? rowMetricObj.value : 0);
    const totalKm = Number(project.lengthKm || 65);
    const isTotalLengthMetric = activeRowMetric.toLowerCase().includes('project length');
    const isRowClearMetric = activeRowMetric === 'ROW Obstruction free Section';
    const rowReqMetric = availableRowMetrics.find(m => m.name === 'ROW Request By Contractor');
    const evaluationBenchmark = (isRowClearMetric && rowReqMetric && Number(rowReqMetric.value) > 0)
      ? Number(rowReqMetric.value)
      : totalKm;

    const remainingKm = isTotalLengthMetric ? 0 : Math.max(0, evaluationBenchmark - val);
    const pct = evaluationBenchmark > 0 ? ((val / evaluationBenchmark) * 100).toFixed(1) : '0';

    const unitStr = rowMetricObj?.unit || 'Km';
    const mainKey = `${activeRowMetric} (${unitStr})`;
    const remKey = isRowClearMetric ? `Pending Contractor Request (${unitStr})` : `Remaining Section (${unitStr})`;

    rowChartData = [{
      name: '',
      [mainKey]: Number(val.toFixed(2)),
      [remKey]: Number(remainingKm.toFixed(2))
    }];

    rowLegendSeries = [
      { key: mainKey, name: mainKey, fill: isRowClearMetric ? '#10b981' : '#3b82f6' },
      ...(remainingKm > 0 ? [{ key: remKey, name: remKey, fill: isRowClearMetric ? '#f59e0b' : '#94a3b8' }] : [])
    ];

    rowBadgeSummary = isTotalLengthMetric 
      ? `Total Project Length: ${val.toFixed(2)} Km`
      : isRowClearMetric
        ? `Cleared: ${val.toFixed(2)} Km / Requested by Contractor: ${evaluationBenchmark.toFixed(2)} Km (${pct}%)`
        : `Achieved: ${val.toFixed(2)} Km / ${totalKm.toFixed(2)} Km (${pct}%)`;
  }

  // Charts mapping for Quantities: Plan vs Completed
  const qtyObj = availableQuantities.find(q => q.name === activeQtyItem) || availableQuantities[0];
  const designVal = Number(qtyObj?.design || 0);
  const planVal = Number(qtyObj?.plan || 0);
  const execVal = Number(qtyObj?.exec || 0);
  const varianceVal = Math.max(0, planVal - execVal);

  const uomMatch = (qtyObj?.name || '').match(/\(([^)]+)\)/);
  const qtyUnit = uomMatch ? uomMatch[1] : '';

  const qtyChartData = [
    { name: 'Design / Contract', 'Value': Number(designVal.toFixed(2)), fill: '#3b82f6', unit: qtyUnit },
    { name: 'Target Plan', 'Value': Number(planVal.toFixed(2)), fill: '#f59e0b', unit: qtyUnit },
    { name: 'To-Date Completed', 'Value': Number(execVal.toFixed(2)), fill: '#10b981', unit: qtyUnit },
    { name: 'Remaining to Plan', 'Value': Number(varianceVal.toFixed(2)), fill: '#ef4444', unit: qtyUnit }
  ];

  const qtyPlanPct = planVal > 0 ? ((execVal / planVal) * 100).toFixed(1) : '0';
  const qtyDesignPct = designVal > 0 ? ((execVal / designVal) * 100).toFixed(1) : '0';
  const qtyBadgeSummary = `Executed: ${execVal.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${qtyUnit} (${qtyPlanPct}% of Plan, ${qtyDesignPct}% of Design)`;

  const seriesBarData = (project.series || []).map(s => ({
    name: s.desc,
    'Progress %': Number((s.progress || 0).toFixed(2)),
  }));

  const hasHighValueRisk = (project.risks || []).some(
    r => r.status === 'Active' && (r.probability * r.impact) >= 15
  );

  const topCriticalRisks = React.useMemo(() => {
    const list = project.risks || [];
    return [...list]
      .filter(r => r.status !== 'Retired')
      .sort((a, b) => (b.probability * b.impact) - (a.probability * a.impact))
      .slice(0, 3);
  }, [project.risks]);

  // Building progress plan data dynamically
  const progressPlanChartData: any[] = [];
  const historyList = React.useMemo(() => {
    return sortProgressPlanHistoryDescending(project.progressPlanHistory || []);
  }, [project.progressPlanHistory]);

  // 1. Month
  if (selectedMonthSource !== 'hide') {
    if (selectedMonthSource === 'current') {
      const cVal = Number((project.progressPlan?.contractor?.month ?? 0).toFixed(2));
      const eVal = Number((project.progressPlan?.era?.month ?? 0).toFixed(2));
      const aVal = Number((project.progressPlan?.actual?.month ?? 0).toFixed(2));
      const mLabel = project.progressPlanLabels?.monthLabel || 'Month';
      progressPlanChartData.push({
        category: 'Month',
        name: mLabel,
        subLabel: 'Current Month Target',
        periodLabel: mLabel,
        Contractor: cVal,
        ERA: eVal,
        Actual: aVal,
        unit: 'Km',
      });
    } else {
      const histItem = historyList.find(h => h.id === selectedMonthSource);
      if (histItem) {
        const cVal = Number((histItem.contractorMonth ?? 0).toFixed(2));
        const eVal = Number((histItem.eraMonth ?? 0).toFixed(2));
        const aVal = Number((histItem.actualMonth ?? 0).toFixed(2));
        progressPlanChartData.push({
          category: 'Month',
          name: histItem.monthLabel,
          subLabel: `Archived Month (EFY ${histItem.efyLabel})`,
          periodLabel: histItem.monthLabel,
          Contractor: cVal,
          ERA: eVal,
          Actual: aVal,
          unit: 'Km',
        });
      }
    }
  }

  // 2. Quarter
  if (selectedQuarterSource !== 'hide') {
    if (selectedQuarterSource === 'current') {
      const cVal = Number((project.progressPlan?.contractor?.quarter ?? 0).toFixed(2));
      const eVal = Number((project.progressPlan?.era?.quarter ?? 0).toFixed(2));
      const aVal = Number((project.progressPlan?.actual?.quarter ?? 0).toFixed(2));
      const qLabel = project.progressPlanLabels?.quarterLabel || 'Quarter';
      progressPlanChartData.push({
        category: 'Quarter',
        name: qLabel,
        subLabel: 'Current Quarterly Target',
        periodLabel: qLabel,
        Contractor: cVal,
        ERA: eVal,
        Actual: aVal,
        unit: 'Km',
      });
    } else {
      const histItem = historyList.find(h => h.id === selectedQuarterSource);
      if (histItem) {
        const cVal = Number((histItem.contractorQuarter ?? 0).toFixed(2));
        const eVal = Number((histItem.eraQuarter ?? 0).toFixed(2));
        const aVal = Number((histItem.actualQuarter ?? 0).toFixed(2));
        const qLabel = histItem.quarterLabel || `Qtr (${histItem.monthLabel})`;
        progressPlanChartData.push({
          category: 'Quarter',
          name: qLabel,
          subLabel: `Archived Quarter (${histItem.monthLabel})`,
          periodLabel: qLabel,
          Contractor: cVal,
          ERA: eVal,
          Actual: aVal,
          unit: 'Km',
        });
      }
    }
  }

  // 3. EFY
  if (selectedEfySource !== 'hide') {
    if (selectedEfySource === 'current') {
      const cVal = Number((project.progressPlan?.contractor?.efy ?? 0).toFixed(2));
      const eVal = Number((project.progressPlan?.era?.efy ?? 0).toFixed(2));
      const aVal = Number((project.progressPlan?.actual?.efy ?? 0).toFixed(2));
      const efyName = project.progressPlanLabels?.efyLabel ? `EFY ${project.progressPlanLabels.efyLabel}` : 'EFY Plan';
      progressPlanChartData.push({
        category: 'EFY',
        name: efyName,
        subLabel: 'Current Fiscal Year Target',
        periodLabel: efyName,
        Contractor: cVal,
        ERA: eVal,
        Actual: aVal,
        unit: 'Km',
      });
    } else {
      const histItem = historyList.find(h => h.id === selectedEfySource);
      if (histItem) {
        const cVal = Number((histItem.contractorEfy ?? 0).toFixed(2));
        const eVal = Number((histItem.eraEfy ?? 0).toFixed(2));
        const aVal = Number((histItem.actualEfy ?? 0).toFixed(2));
        progressPlanChartData.push({
          category: 'EFY',
          name: `EFY ${histItem.efyLabel}`,
          subLabel: `Archived EFY at ${histItem.monthLabel}`,
          periodLabel: `EFY ${histItem.efyLabel} (${histItem.monthLabel})`,
          Contractor: cVal,
          ERA: eVal,
          Actual: aVal,
          unit: 'Km',
        });
      }
    }
  }

  // 4. Cumulative
  if (selectedCumulativeSource !== 'hide') {
    if (selectedCumulativeSource === 'current') {
      const cVal = Number((project.progressPlan?.contractor?.todate ?? 0).toFixed(2));
      const eVal = Number((project.progressPlan?.era?.todate ?? 0).toFixed(2));
      const aVal = Number((project.progressPlan?.actual?.todate ?? 0).toFixed(2));
      progressPlanChartData.push({
        category: 'Cumulative',
        name: 'Cumulative To-Date',
        subLabel: 'Current Live Cumulative',
        periodLabel: 'To-Date',
        Contractor: cVal,
        ERA: eVal,
        Actual: aVal,
        unit: 'Km',
      });
    } else {
      const histItem = historyList.find(h => h.id === selectedCumulativeSource);
      if (histItem) {
        const cVal = Number((histItem.contractorTodate ?? 0).toFixed(2));
        const eVal = Number((histItem.eraTodate ?? 0).toFixed(2));
        const aVal = Number((histItem.actualTodate ?? 0).toFixed(2));
        progressPlanChartData.push({
          category: 'Cumulative',
          name: `Cum (${histItem.monthLabel})`,
          subLabel: `Archived To-Date at ${histItem.monthLabel}`,
          periodLabel: `Cum To-Date at ${histItem.monthLabel}`,
          Contractor: cVal,
          ERA: eVal,
          Actual: aVal,
          unit: 'Km',
        });
      }
    }
  }

  let origStop = false;
  let revStop = false;
  let actStop = false;

  const sCurveChartData = (project.monthly && project.monthly.length > 0)
    ? project.monthly.map((m, idx) => {
        let orig: number | null = null;
        if (!origStop) {
          const raw = m.originalPlan;
          if (raw !== '' && raw !== null && raw !== undefined && !isNaN(Number(raw))) {
            const num = Number(raw);
            if (num >= 100) {
              orig = 100;
              origStop = true;
            } else if (num >= 0) {
              orig = num;
            }
          }
        }

        let rev: number | null = null;
        if (!revStop) {
          const raw = m.revisedPlan;
          if (raw !== '' && raw !== null && raw !== undefined && !isNaN(Number(raw))) {
            const num = Number(raw);
            if (num >= 100) {
              rev = 100;
              revStop = true;
            } else if (num >= 0) {
              rev = num;
            }
          }
        }

        let act: number | null = null;
        if (!actStop) {
          const raw = m.actual;
          if (raw !== '' && raw !== null && raw !== undefined && !isNaN(Number(raw))) {
            const num = Number(raw);
            if (num >= 100) {
              act = 100;
              actStop = true;
            } else if (num > 0 || (idx === 0 && num === 0)) {
              act = num;
            }
          }
        }

        return {
          name: m.month,
          'Original Plan (%)': orig,
          'Revised Plan (%)': rev,
          'To-Date Actual (%)': act
        };
      })
    : [];

  const exchangeRate = project.usdExchangeRate !== undefined ? project.usdExchangeRate : 57.50;

  const getCalculatedPercent = (itemDesc: string, amount: number, rate: number = exchangeRate) => {
    const isDB = project.contractType === 'DB';
    const totalSeriesSum = (project.series || []).reduce((sum, s) => sum + (s.contractAmt || 0), 0);
    const provisionalSum = project.provisionalSum || 0;
    
    // Find dayworks
    const dayworksItem = (project.series || []).find(s => 
      s.code === '11000' || 
      s.desc.toLowerCase().includes('day work') || 
      s.desc.toLowerCase().includes('dayworks')
    );
    const dayworksAmt = dayworksItem ? (dayworksItem.contractAmt || 0) : 0;

    const lowerDesc = itemDesc.toLowerCase();
    
    if (lowerDesc.trim() === 'total todate bill summary' || lowerDesc.includes('bill summary')) {
      const orig = (project.origAmount || 0) * 1_000_000 || totalSeriesSum;
      return orig > 0 ? (amount / orig) * 100 : 0;
    }

    if (lowerDesc.trim() === 'remaining') {
      const orig = (project.origAmount || 0) * 1_000_000 || totalSeriesSum;
      return orig > 0 ? (amount / orig) * 100 : 0;
    }

    const isAdvancePay = lowerDesc.includes('advance payment');
    const isAdvanceRepay = lowerDesc.includes('repayment') || lowerDesc.includes('repay') || lowerDesc.includes('amortization');

    if (isAdvancePay || isAdvanceRepay) {
      if (!isDB) {
        // =(Advance Payment/(Total SeriesItem Sum -Provisional Sum-dayworks))
        const denominator = totalSeriesSum - provisionalSum - dayworksAmt;
        if (denominator > 0) {
          return (amount / denominator) * 100;
        }
      } else {
        // DB: =(Advance Payment/E-original Contract base of Contract Sum (Birr))
        const baseAmount = ((project.origAmount || 1) * 1_000_000) / 1.15;
        if (baseAmount > 0) {
          return (amount / baseAmount) * 100;
        }
      }
    }

    // CHECK FOR RETENTION MONEY OR A NEW ROW
    const isRetention = lowerDesc.includes('retention');

    const defaultKeys = [
      'advance payment',
      'advance repayment',
      'repayment of advance',
      'amortization of advance',
      'bill summary',
      'subtotal',
      'sub total',
      'sub-total',
      'remaining',
      'price adjustment',
      'certified ipc',
      'certified todate'
    ];
    const isNewRow = !defaultKeys.some(key => lowerDesc.includes(key));

    if (isRetention || isNewRow) {
      const origVal = (project.origAmount || 1) * 1_000_000;
      const originalMinusVat = origVal / 1.15; // Net amount (Original contract amount excluding 15% VAT)
      if (originalMinusVat > 0) {
        return (amount / originalMinusVat) * 100;
      }
    }

    // Default percentage fallback representation
    const orig = (project.origAmount || 1) * 1_000_000;
    return orig > 0 ? (amount / orig) * 100 : 0;
  };

  const paymentListRaw = project.payment || [];

  const paymentChartData = paymentListRaw.map(p => ({
    name: p.item,
    'Paid (%)': getCalculatedPercent(p.item, p.amount, exchangeRate),
    'Amount (Birr)': p.amount
  }));

  const totalProjectKmForAnnual = project.lengthKm || 65;
  const annualChartData = (project.annual || []).map(a => {
    const kmVal = a.km !== undefined ? a.km : (a.amount <= (totalProjectKmForAnnual * 2) ? a.amount : Number(((a.percent / 100) * totalProjectKmForAnnual).toFixed(2)));
    const pctVal = totalProjectKmForAnnual > 0 ? (kmVal / totalProjectKmForAnnual) * 100 : (a.percent || 0);
    return {
      name: a.year.toString(),
      'Progress (%)': Number(pctVal.toFixed(2)),
      'Accomplished (Km)': Number(kmVal.toFixed(2))
    };
  });

  const hasSpurRoad = Boolean(
    (project.name && project.name.toLowerCase().includes('spur')) ||
    (project.spurRoadLengthKm !== undefined && project.spurRoadLengthKm > 0)
  );

  const activeRoadType = hasSpurRoad ? dashboardRoadType : 'main';

  const totalProjectKm = project.lengthKm || 65;
  const spurRoadTargetKm = hasSpurRoad ? (project.spurRoadLengthKm ?? 8.8) : 0;
  const mainRoadTargetKm = hasSpurRoad ? Math.max(0, Number((totalProjectKm - spurRoadTargetKm).toFixed(2))) : totalProjectKm;

  const linearSections: { id: keyof LinearData; name: string; color: string; hex: string; hover: string }[] = [
    { id: 'subgrade', name: 'Sub-Grade', color: 'bg-amber-800', hex: '#92400e', hover: 'hover:bg-amber-700' },
    ...(project.hasCappingLayer !== false ? [{ id: 'capping' as keyof LinearData, name: 'Capping Layers', color: 'bg-yellow-700', hex: '#a16207', hover: 'hover:bg-yellow-600' }] : []),
    { id: 'subbase', name: 'Sub-Base', color: 'bg-zinc-500', hex: '#71717a', hover: 'hover:bg-zinc-400' },
    { id: 'basecourse', name: 'Base-Course', color: 'bg-slate-500', hex: '#64748b', hover: 'hover:bg-slate-400' },
    ...(project.hasDbmLayer ? [{ id: 'dbm' as keyof LinearData, name: 'DBM (Dense Bituminous Macadam)', color: 'bg-teal-800', hex: '#115e59', hover: 'hover:bg-teal-700' }] : []),
    { id: 'asphalt', name: 'Asphalt Concrete (AC)', color: 'bg-indigo-950', hex: '#1e1b4b', hover: 'hover:bg-slate-900' }
  ];

  const mainLinear = project.linear || { subgrade: [], capping: [], subbase: [], basecourse: [], asphalt: [] };
  const spurLinear = project.linearSpur || { subgrade: [], capping: [], subbase: [], basecourse: [], asphalt: [] };

  const getRowExec = (r: any) => {
    if (typeof r.exec === 'number' && !isNaN(r.exec) && r.exec > 0) return r.exec;
    if (r.from && r.to) return Math.max(0, parseStation(r.to) - parseStation(r.from));
    return 0;
  };

  const formatChainageKm = (km: number) => {
    const safeKm = Math.max(0, Number.isFinite(km) ? km : 0);
    const whole = Math.floor(safeKm);
    let meters = Math.round((safeKm - whole) * 1000);
    if (meters >= 1000) return `${whole + 1}+000`;
    return `${whole}+${String(meters).padStart(3, '0')}`;
  };

  const getAxisStepKm = (len: number) => {
    if (len <= 0) return 1;
    const raw = len / 6;
    const candidates = [0.5, 1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100];
    return candidates.find(c => c >= raw) ?? Math.ceil(raw / 50) * 50;
  };

  type PlottedSegment = {
    key: string;
    leftPct: number;
    widthPct: number;
    fromKm: number;
    toKm: number;
    lengthKm: number;
    fromLabel: string;
    toLabel: string;
    isSpur: boolean;
  };

  const buildPlottedSegments = (
    list: any[],
    roadLenKm: number,
    offsetKm: number,
    totalAxisKm: number,
    isSpur: boolean
  ): PlottedSegment[] => {
    if (totalAxisKm <= 0 || roadLenKm <= 0) return [];
    const out: PlottedSegment[] = [];
    list.forEach((r, idx) => {
      const execVal = typeof r?.exec === 'number' && !isNaN(r.exec) ? r.exec : 0;
      const hasRange = Boolean(r?.from && r?.to);
      if (!hasRange || execVal <= 0) return;

      const rawStart = parseStation(r.from);
      const rawEnd = parseStation(r.to);
      const start = Math.max(0, Math.min(rawStart, rawEnd));
      const plannedEnd = Math.min(roadLenKm, Math.max(rawStart, rawEnd));
      if (plannedEnd <= start) return;

      // For partial execution inside a station block, fill only the executed length from start
      const execEnd = Math.min(plannedEnd, start + execVal);
      if (execEnd <= start) return;

      const leftPct = ((offsetKm + start) / totalAxisKm) * 100;
      const widthPct = ((execEnd - start) / totalAxisKm) * 100;
      if (widthPct <= 0) return;

      out.push({
        key: `${isSpur ? 's' : 'm'}_${r.no ?? idx}_${start.toFixed(3)}_${execEnd.toFixed(3)}`,
        leftPct: Math.max(0, Math.min(100, leftPct)),
        widthPct: Math.min(100 - Math.max(0, leftPct), widthPct),
        fromKm: start,
        toKm: execEnd,
        lengthKm: execEnd - start,
        fromLabel: formatChainageKm(start),
        toLabel: formatChainageKm(execEnd),
        isSpur,
      });
    });
    return out;
  };

  const dashboardAxisTargetKm =
    activeRoadType === 'main'
      ? mainRoadTargetKm
      : activeRoadType === 'spur'
      ? spurRoadTargetKm
      : totalProjectKm;

  const dashboardAxisTicks = (() => {
    const len = Math.max(0, dashboardAxisTargetKm);
    if (len <= 0) return [{ km: 0, pct: 0, label: '0+000' }];
    const step = getAxisStepKm(len);
    const ticks: { km: number; pct: number; label: string }[] = [];
    for (let km = 0; km < len; km += step) {
      // Avoid crowding the final end-of-project tick
      if (len - km < step * 0.4 && km !== 0) continue;
      ticks.push({ km, pct: (km / len) * 100, label: formatChainageKm(km) });
    }
    ticks.push({ km: len, pct: 100, label: formatChainageKm(len) });
    return ticks;
  })();

  const spurDividerPct =
    activeRoadType === 'combined' && hasSpurRoad && totalProjectKm > 0 && spurRoadTargetKm > 0
      ? (mainRoadTargetKm / totalProjectKm) * 100
      : null;

  const dashboardProgressChartData = linearSections.map((sec) => {
    const mainList = mainLinear[sec.id] || [];
    const spurList = spurLinear[sec.id] || [];

    const mainExec = mainList.reduce((sum, r) => sum + getRowExec(r), 0);
    const spurExec = spurList.reduce((sum, r) => sum + getRowExec(r), 0);
    const combinedExec = mainExec + spurExec;

    let displayTarget = totalProjectKm;
    let displayExec = combinedExec;
    let plottedSegments: PlottedSegment[] = [];

    if (activeRoadType === 'main') {
      displayTarget = mainRoadTargetKm;
      displayExec = mainExec;
      plottedSegments = buildPlottedSegments(mainList, mainRoadTargetKm, 0, displayTarget, false);
    } else if (activeRoadType === 'spur') {
      displayTarget = spurRoadTargetKm;
      displayExec = spurExec;
      plottedSegments = buildPlottedSegments(spurList, spurRoadTargetKm, 0, displayTarget, true);
    } else {
      displayTarget = totalProjectKm;
      displayExec = combinedExec;
      plottedSegments = [
        ...buildPlottedSegments(mainList, mainRoadTargetKm, 0, displayTarget, false),
        ...(hasSpurRoad
          ? buildPlottedSegments(spurList, spurRoadTargetKm, mainRoadTargetKm, displayTarget, true)
          : []),
      ];
    }

    const fillPct = Math.min(100, (displayExec / (displayTarget || 1)) * 100);
    const remainingKm = Math.max(0, displayTarget - displayExec);

    return {
      id: sec.id,
      name: sec.name,
      color: sec.color,
      hex: sec.hex,
      mainKm: Number(mainExec.toFixed(2)),
      spurKm: Number(spurExec.toFixed(2)),
      combinedKm: Number(combinedExec.toFixed(2)),
      displayExec: Number(displayExec.toFixed(2)),
      remainingKm: Number(remainingKm.toFixed(2)),
      displayTarget: Number(displayTarget.toFixed(2)),
      fillPct: Number(fillPct.toFixed(2)),
      mainSegments: mainList.length,
      spurSegments: spurList.length,
      plottedSegments,
    };
  });

  const readAndCompressImageFile = (file: File): Promise<string | null> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve(null);
      reader.onload = (ev) => {
        const rawResult = ev.target?.result;
        if (typeof rawResult !== 'string' || !rawResult) {
          resolve(null);
          return;
        }
        // Keep SVGs or animated GIFs intact unless oversized
        const isSvgOrGif = /^data:image\/(svg\+xml|gif)/i.test(rawResult);
        if (isSvgOrGif) {
          resolve(rawResult);
          return;
        }
        const imgEl = new Image();
        imgEl.onload = () => {
          const maxDim = 1280;
          const { naturalWidth, naturalHeight } = imgEl;
          if (naturalWidth === 0 || naturalHeight === 0) {
            resolve(rawResult);
            return;
          }
          const needsResize = naturalWidth > maxDim || naturalHeight > maxDim || rawResult.length > 160_000;
          if (!needsResize) {
            resolve(rawResult);
            return;
          }
          const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
          const targetW = Math.max(1, Math.round(naturalWidth * scale));
          const targetH = Math.max(1, Math.round(naturalHeight * scale));
          try {
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawResult);
              return;
            }
            // Fill solid white background so transparent PNGs/WebPs don't render black when exported as JPEG
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(imgEl, 0, 0, targetW, targetH);

            let compressed = canvas.toDataURL('image/jpeg', 0.78);
            if (compressed.length > 220_000) {
              compressed = canvas.toDataURL('image/jpeg', 0.66);
            }
            if (compressed.length > 280_000) {
              compressed = canvas.toDataURL('image/jpeg', 0.56);
            }
            resolve(compressed.length < rawResult.length ? compressed : rawResult);
          } catch {
            resolve(rawResult);
          }
        };
        imgEl.onerror = () => resolve(rawResult.startsWith('data:image/') ? rawResult : null);
        imgEl.src = rawResult;
      };
      reader.readAsDataURL(file);
    });
  };

  const processImageFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const allSelected = Array.from(fileList);
    const files = allSelected.filter(
      (f) =>
        !f.type ||
        f.type.startsWith('image/') ||
        /\.(png|jpe?g|jfif|webp|gif|bmp|svg|avif|heic|heif|tiff?)$/i.test(f.name)
    );
    if (files.length === 0) {
      setGalleryNotice('Selected files are not recognized image formats (PNG, JPG, WebP, GIF, SVG).');
      return;
    }

    setGalleryNotice(null);
    setIsUploadingImages(true);
    try {
      const processed: string[] = [];
      let failedCount = 0;

      // Process in small concurrent batches of 3 to avoid memory spikes when many photos are selected
      for (let i = 0; i < files.length; i += 3) {
        const batch = files.slice(i, i + 3);
        const batchResults = await Promise.all(batch.map(readAndCompressImageFile));
        batchResults.forEach((res) => {
          if (typeof res === 'string' && res.length > 0) {
            processed.push(res);
          } else {
            failedCount++;
          }
        });
      }

      if (processed.length === 0) {
        setGalleryNotice('Could not read the selected image file(s). Please try PNG, JPG, or WebP format.');
        return;
      }

      if (failedCount > 0) {
        setGalleryNotice(`Uploaded ${processed.length} photo(s); ${failedCount} file(s) could not be read.`);
      }

      if (onUploadImages) {
        onUploadImages(processed);
      } else if (onProjectUpdate) {
        const nextImages = [...latestImagesRef.current, ...processed];
        latestImagesRef.current = nextImages;
        onProjectUpdate({ images: nextImages }, `Field photo attachment Uploaded (${processed.length})`);
      } else {
        processed.forEach((dataUrl) => onUploadImage(dataUrl));
      }
    } finally {
      setIsUploadingImages(false);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void processImageFiles(files);
    }
    e.target.value = '';
  };

  // Integrated Performance calculations for Alerts and Reports via unified EVM engine
  const evm = calculateProjectEvm(project);
  const { BAC, AC, EV, PV, plannedPct, CPI, SPI } = evm;

  const rateIpc = project.usdExchangeRate || 57.50;
  const trackerIpcs = project.ipcTracker || [];

  const SV_pct = PV > 0 ? ((EV - PV) / PV) * 100 : 0;

  // Comprehensive Payment Maturity Audit Calculations (FIDIC 56-Day Window)
  const todayDate = new Date();
  
  let totalCertifiedEtbSum = 0;
  let totalCertifiedUsdSum = 0;
  
  let totalPaidEtbSum = 0;
  let totalPaidUsdSum = 0;

  let totalUnpaidEtbSum = 0;
  let totalUnpaidUsdSum = 0;

  let maturedUnpaidEtbSum = 0;
  let maturedUnpaidUsdSum = 0;
  
  let withinMaturityUnpaidEtbSum = 0;
  let withinMaturityUnpaidUsdSum = 0;

  let totalIpcCount = trackerIpcs.length;
  let paidIpcCount = 0;
  let unpaidIpcCount = 0;
  let maturedIpcCount = 0;
  let withinMaturityIpcCount = 0;

  trackerIpcs.forEach(item => {
    const etbAmt = item.certifiedEtb || 0;
    const usdAmt = item.certifiedUsd || 0;

    totalCertifiedEtbSum += etbAmt;
    totalCertifiedUsdSum += usdAmt;

    const isEtbUnpaid = (item.statusEtb || item.status) === 'Unpaid';
    const isUsdUnpaid = (item.statusUsd || item.status) === 'Unpaid';
    const isFullyPaid = !isEtbUnpaid && !isUsdUnpaid;

    let daysElapsed: number | null = null;
    if (item.submissionDate) {
      const d = new Date(item.submissionDate);
      if (!isNaN(d.getTime())) {
        daysElapsed = Math.floor((todayDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
      }
    }

    const isMatured = !isClosed && (isEtbUnpaid || isUsdUnpaid) && daysElapsed !== null && daysElapsed > 56;
    const isWithinMaturity = !isClosed && (isEtbUnpaid || isUsdUnpaid) && (!isMatured);

    if (isFullyPaid || isClosed) {
      paidIpcCount++;
      totalPaidEtbSum += etbAmt;
      totalPaidUsdSum += usdAmt;
    } else {
      unpaidIpcCount++;
      if (isEtbUnpaid) totalUnpaidEtbSum += etbAmt; else totalPaidEtbSum += etbAmt;
      if (isUsdUnpaid) totalUnpaidUsdSum += usdAmt; else totalPaidUsdSum += usdAmt;

      if (isMatured && !isClosed) {
        maturedIpcCount++;
        if (isEtbUnpaid) maturedUnpaidEtbSum += etbAmt;
        if (isUsdUnpaid) maturedUnpaidUsdSum += usdAmt;
      } else if (isWithinMaturity && !isClosed) {
        withinMaturityIpcCount++;
        if (isEtbUnpaid) withinMaturityUnpaidEtbSum += etbAmt;
        if (isUsdUnpaid) withinMaturityUnpaidUsdSum += usdAmt;
      }
    }
  });

  const totalCertifiedCombined = totalCertifiedEtbSum + (totalCertifiedUsdSum * rateIpc);
  const totalPaidCombined = totalPaidEtbSum + (totalPaidUsdSum * rateIpc);
  const totalUnpaidCombined = totalUnpaidEtbSum + (totalUnpaidUsdSum * rateIpc);
  const maturedUnpaidCombined = maturedUnpaidEtbSum + (maturedUnpaidUsdSum * rateIpc);
  const withinMaturityUnpaidCombined = withinMaturityUnpaidEtbSum + (withinMaturityUnpaidUsdSum * rateIpc);

  const rowClearMetric = (project.rowMetrics || []).find(m => m.name === 'ROW Obstruction free Section')?.value || 0;
  const rowRequestedMetric = (project.rowMetrics || []).find(m => m.name === 'ROW Request By Contractor')?.value || 0;
  // Official comparison for any ROW evaluation is between ROW Request By Contractor and ROW Obstruction free Section
  const rowEvaluationDenominator = rowRequestedMetric > 0 ? rowRequestedMetric : project.lengthKm;
  const rowImpediment = Math.max(0, rowEvaluationDenominator - rowClearMetric);

  // Compile active warning alerts list
  const healthAlerts: { type: 'critical' | 'warning' | 'info'; title: string; desc: string; field: string }[] = [];

  if (CPI < 0.9) {
    healthAlerts.push({
      type: 'critical',
      field: 'CPI Index',
      title: 'Cost Control Overrun (CPI Alert Limit Exceeded)',
      desc: `Cost Performance Index of ${CPI.toFixed(3)} is under the standard 0.9 approval threshold, indicating cumulative certified outlays exceed actual physical output value.`
    });
  }
  if (SV_pct < -10) {
    healthAlerts.push({
      type: 'critical',
      field: 'Schedule Variance %',
      title: 'Critical Path Schedule Variance (SV Alert Limit)',
      desc: `The calculated schedule variance has slipped behind schedule by ${Math.abs(SV_pct).toFixed(2)}% (Limit: 10%), signifying significant physical timeline delay.`
    });
  }
  if (SPI < 0.9) {
    healthAlerts.push({
      type: 'warning',
      field: 'Timeline Velocity Index',
      title: 'Construction Velocity Retardation (SPI Alert)',
      desc: `Timeline Velocity Index of ${SPI.toFixed(3)} is under 0.90, which demands immediate contractor equipment mobilization acceleration.`
    });
  }
  if (plannedPct - project.physicalProgress > 10) {
    healthAlerts.push({
      type: 'warning',
      field: 'Progress Deviation Map',
      title: 'Major Physical S-Curve Lag',
      desc: `Project physical progress of ${project.physicalProgress.toFixed(2)}% is lagging the ${evm.planLabel || 'planned'} milestone of ${plannedPct.toFixed(2)}% by a gap of ${(plannedPct - project.physicalProgress).toFixed(2)}%.`
    });
  }
  if (criticalBonds.length > 0) {
    healthAlerts.push({
      type: 'critical',
      field: 'Bonds Guarantee',
      title: 'Unsecured Contractor Security Escrows (Bond Alert)',
      desc: `There are ${criticalBonds.length} performance or advance mobilization bank guarantees that are expired or expiring within the critical 45-day liability fence.`
    });
  }
  if (rowImpediment > 5) {
    healthAlerts.push({
      type: 'warning',
      field: 'ROW Impediments',
      title: 'Right-Of-Way Property Dispute Redzone',
      desc: `Pending utilities/disputed property length of ${rowImpediment.toFixed(2)} Km is over the 5 Km risk limit, blocking earthworks mobilization.`
    });
  }

  if (totalUnpaidCombined > 0) {
    healthAlerts.push({
      type: 'critical',
      field: 'Unpaid Certified Balances',
      title: 'Overdue Certified IPC Balances (FIDIC Clausal Default)',
      desc: `Total outstanding certified amount remains unpaid: Br. ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(totalUnpaidCombined)}. ${maturedIpcCount > 0 ? `Includes ${maturedIpcCount} matured IPC(s) exceeding the 56-day threshold.` : ''}`
    });
  }




  return (
    <div className="space-y-0">

      {/* Page Header - One Single Row with Title, Status, Export, and Delete */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 dark:border-slate-800 pb-1 mb-0 text-[12px]">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-800 dark:text-white uppercase tracking-tight flex items-center gap-2">
            Project Executive Dashboard
          </h1>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
          {/* Status selector / badge */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-xl text-[12px]">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Lifecycle Status:
            </span>
            {(() => {
              const isClosed = isProjectClosed(project.status);
              const isMaster = isMasterAdminOnly(currentUserObj);
              const isDirAuth = currentUserObj?.role === 'directorate_admin' && (
                !currentUserObj.assignedDirectorate || 
                (project.programDirectorate || 'Southern') === currentUserObj.assignedDirectorate
              );
              
              // Rule 1: Once changed to closed status, ONLY Master Admin can change it back
              // Rule 2: Active project lifecycle status can ONLY be changed by Directorate Admin (or Master Admin)
              const canManage = isClosed ? isMaster : (isDirAuth || isMaster);

              return canManage ? (
                <ProjectLifecycleStatusDropdown
                  status={project.status}
                  onChangeStatus={(newStatus) => {
                    if (onUpdateProjectStatus) {
                      onUpdateProjectStatus(project.id, newStatus);
                    }
                  }}
                  currentUserObj={currentUserObj}
                  size="md"
                />
              ) : (
                <span 
                  className="text-[12px] font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
                  title={isClosed ? "Project lifecycle is closed. Once changed to closed status, it can only be changed back by Master Admin only." : "Project lifecycle status can only be changed by Directorate Admin."}
                >
                  <span>{project.status || 'In Progress'}</span>
                  {isClosed ? (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                      🔒 Closed (Master Admin only)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                      Directorate Admin only
                    </span>
                  )}
                </span>
              );
            })()}
          </div>



          {/* Official Monthly Reminder Window Button */}
          <button
            type="button"
            onClick={() => setIsMonthlyReminderOpen(true)}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-[12px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 border ${
              monthlyWindowInfo.isWindowActive
                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 dark:text-amber-300 dark:border-amber-700'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700'
            }`}
            title={`Official Monthly KPI, Status Report & Consultant Evaluation Reminder (${monthlyWindowInfo.windowStartFormatted} → ${monthlyWindowInfo.windowEndFormatted})`}
          >
            <Bell className={`w-3.5 h-3.5 ${monthlyWindowInfo.isWindowActive ? 'text-amber-600 dark:text-amber-400 animate-bounce' : 'text-slate-400'}`} />
            <span>Monthly Reminder</span>
            {monthlyWindowInfo.isWindowActive && (
              <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-amber-600 text-white font-mono">
                {monthlyWindowInfo.daysRemaining}d
              </span>
            )}
          </button>

          {/* Print Monthly Summary PDF button */}
          <button
            type="button"
            onClick={() => {
              const targetMonth = resolveTargetMonthYYYYMM(project);
              downloadMonthlyActivitiesSummaryPdf({
                project,
                targetMonthYYYYMM: targetMonth,
                currentUser: currentUserObj
              });
            }}
            className="flex items-center gap-1.5 px-3 py-1 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-xl text-[12px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            title={`Download Printable Monthly Activities Summary PDF (${formatMonthDisplayLabel(resolveTargetMonthYYYYMM(project))})`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Monthly Summary</span>
          </button>

          {/* Delete project option for CPM Admins and Master Admins only */}
          {(() => {
            const isAuthorizedAdmin = currentUserObj && (
              currentUserObj.role === 'admin' || 
              currentUserObj.role === 'master_admin' || 
              currentUserObj.role === 'cpm_admin' || 
              currentUserObj.username === 'proj_1781786415663' ||
              (currentUserObj.username && currentUserObj.username.toLowerCase().includes('ersido'))
            );
            const canDelete = Boolean(isAuthorizedAdmin && onDeleteProject);

            return canDelete && (
              <button
                onClick={() => {
                  if (onDeleteProject) onDeleteProject(project.id);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 rounded-xl text-[12px] font-bold transition cursor-pointer"
                title="Permanently Delete Project (CPM Admins & Master Admin only)"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                <span>Delete Project</span>
              </button>
            );
          })()}
        </div>
      </div>

      {/* Printable / Capturable Visual Dashboard Content */}
      <div id="dashboard-view-content" className="space-y-0">

      {/* Automated Notification Banner: Upcoming Milestone Deadlines within Next 30 Days */}
      <UpcomingMilestonesBanner
        projectId={project.id}
        deadlines={upcomingMilestoneDeadlines}
        onNavigateTab={onSwitchTab}
        onOpenDlpRegister={() => {
          setIsDlpManagementExpanded(true);
          openDlpModal('list');
        }}
        onOpenMonthlyReminder={() => setIsMonthlyReminderOpen(true)}
      />

      {/* Unified Compact Cascade Alerts View (Single Row Layout) */}
      {(() => {
        const dlpInfo = getProjectDlpInfo(project, currentTick);
        const evmMetrics = calculateProjectEvm(project);
        const estimatedCompletionDate = getRevisedCompletionDate(project.startDate, project.origDays, project.eotDays || 0, project.interimEotDays || 0) || new Date();
        const daysToCompletion = Math.ceil((estimatedCompletionDate.getTime() - currentTick.getTime()) / (1000 * 60 * 60 * 24));
        
        const isCompletedLifecycle = project.status === 'Completed' || project.status === 'Completed and Closed';
        const isTerminalOrCompleted = isCompletedLifecycle || isClosed || project.status === 'Terminated';
        const isNearingCompletionAlert = !isTerminalOrCompleted && daysToCompletion <= 60 && daysToCompletion >= -180;
        const physicalSlippageVal = evmMetrics.plannedPct - evmMetrics.actualPct;
        const hasSignificantPhysicalSlippage = !isTerminalOrCompleted && physicalSlippageVal > 15;

        // Show DLP Management ONLY for Completed or Completed and Closed projects
        const showDlpAlert = isCompletedLifecycle;
        const showDlpPanel = isCompletedLifecycle;

        const otherActiveAlertsCount = (hasCriticalBonds ? 1 : 0) + (isNearingCompletionAlert ? 1 : 0) + (hasSignificantPhysicalSlippage ? 1 : 0);
        if (!showDlpAlert && !showDlpPanel && otherActiveAlertsCount === 0) return null;

        const pad = (n: number) => String(n).padStart(2, '0');
        const defectsCount = (project.dlpDefects || []).length;
        const gridColsClass = otherActiveAlertsCount >= 3 ? 'md:grid-cols-3' : otherActiveAlertsCount === 2 ? 'md:grid-cols-2' : 'grid-cols-1';

        return (
          <div className="mb-3 space-y-3">
            {/* BIG SIZE PROMINENT DEFECT LIABILITY PERIOD (DLP) BANNER CARD */}
            {showDlpAlert && (
              <div 
                onClick={() => setIsDlpManagementExpanded(prev => !prev)}
                className={`border-l-4 rounded-xl p-4 sm:p-5 shadow-md flex flex-col justify-between cursor-pointer transition hover:scale-[1.003] hover:shadow-lg ${
                  dlpInfo.isExpired
                    ? 'bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white border-blue-500'
                    : dlpInfo.isNearExpiry
                      ? 'bg-gradient-to-r from-amber-950 via-rose-950 to-amber-950 text-white border-amber-500'
                      : 'bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white border-emerald-500'
                }`}
                title="Click Open DLP Register to show or hide Defect Liability Management"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-white/10 border border-white/20 shrink-0">
                      <ShieldCheck className={`w-6 h-6 ${
                        dlpInfo.isExpired ? 'text-blue-400' : dlpInfo.isNearExpiry ? 'text-amber-400' : 'text-emerald-400'
                      }`} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-white">
                          Defect Liability Period (DLP) &amp; Final Acceptance Status
                        </h3>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                          dlpInfo.isExpired
                            ? 'bg-blue-500/30 text-blue-300 border border-blue-500/50'
                            : dlpInfo.isNearExpiry
                              ? 'bg-amber-500/30 text-amber-300 border border-amber-500/50 animate-pulse'
                              : 'bg-emerald-500/30 text-emerald-300 border border-emerald-500/50'
                        }`}>
                          {dlpInfo.statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Project completed. Real-time Defect Liability Period countdown, remedial work tracking, and Final Acceptance Certificate (FAC) eligibility.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {defectsCount > 0 && (
                      <span className="text-xs font-black bg-rose-500/30 text-rose-300 px-3 py-1 rounded-lg border border-rose-500/50 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-rose-400" />
                        {defectsCount} Registered Defect{defectsCount > 1 ? 's' : ''}
                      </span>
                    )}
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDlpModal('add');
                        }}
                        className="text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg border border-emerald-400/50 flex items-center gap-1.5 cursor-pointer shadow-xs transition active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Log New Defect</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDlpModal('settings');
                      }}
                      className="text-xs font-bold bg-white/10 hover:bg-white/20 text-slate-200 px-2.5 py-1.5 rounded-lg border border-white/20 flex items-center gap-1 cursor-pointer transition"
                      title="Configure DLP dates"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">DLP Dates</span>
                    </button>
                    <button
                      type="button"
                      aria-expanded={isDlpManagementExpanded}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsDlpManagementExpanded(prev => !prev);
                      }}
                      className={`text-xs font-bold px-3 py-1.5 rounded-lg border cursor-pointer transition flex items-center gap-1.5 active:scale-95 ${
                        isDlpManagementExpanded
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-xs'
                          : 'text-emerald-300 bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/40 underline'
                      }`}
                    >
                      <span>{isDlpManagementExpanded ? 'Hide DLP Register ↑' : 'Open DLP Register →'}</span>
                    </button>
                  </div>
                </div>

                <div className="bg-black/30 rounded-xl p-3 sm:p-4 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] uppercase font-extrabold text-slate-400 block">
                      {dlpInfo.isExpired ? 'Final Acceptance Eligibility' : 'Active DLP Countdown Clock'}
                    </span>
                    <div className="text-lg sm:text-xl font-black font-mono text-white mt-0.5">
                      {dlpInfo.isExpired ? (
                        <span className="text-blue-300">
                          DLP Ended ({dlpInfo.dlpDays} days passed). Eligible for FAC issuance.
                        </span>
                      ) : (
                        <span className="text-emerald-300">
                          {dlpInfo.daysRemaining}d {pad(dlpInfo.hoursRemaining)}h {pad(dlpInfo.minutesRemaining)}m {pad(dlpInfo.secondsRemaining)}s <span className="text-xs font-normal text-slate-400">(Ends: {dlpInfo.endDateStr})</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-full sm:w-72 space-y-1.5">
                    <div className="flex justify-between items-center text-xs font-mono text-slate-300">
                      <span>DLP Duration: <strong>{dlpInfo.dlpDays} Days</strong></span>
                      <span>{dlpInfo.elapsedPct.toFixed(1)}% Completed</span>
                    </div>
                    <div className="w-full bg-white/10 h-2.5 rounded-full overflow-hidden p-0.5 border border-white/15">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          dlpInfo.isExpired ? 'bg-blue-400' : dlpInfo.isNearExpiry ? 'bg-amber-400' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${dlpInfo.elapsedPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Defect Liability Management Panel (visible when Open DLP Register is clicked) */}
            {showDlpPanel && isDlpManagementExpanded && (
              <DefectLiabilityManagementPanel
                project={project}
                allProjects={allProjects}
                currentTick={currentTick}
                currentUserObj={currentUserObj}
                onSelectProject={onSelectProject}
                onProjectUpdate={onProjectUpdate}
                onUpdateProjectStatus={onUpdateProjectStatus}
                onOpenDlpModal={openDlpModal}
              />
            )}

            {/* Other Active Alerts Grid */}
            {otherActiveAlertsCount > 0 && (
              <div className={`grid grid-cols-1 ${gridColsClass} gap-2 items-stretch`}>

                {/* Alert Card 1: Bank Guarantees */}
                {hasCriticalBonds && (
                  <div className="bg-gradient-to-r from-rose-50 to-amber-50/80 dark:from-rose-950/30 dark:to-amber-950/30 border-l-3 border-rose-500 rounded-lg p-2 shadow-2xs flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 animate-pulse" />
                        <span className="text-[10px] font-black uppercase text-rose-900 dark:text-rose-300 truncate">
                          Bank Guarantees Warning
                        </span>
                      </div>
                      <span className="text-[8px] font-black uppercase bg-rose-200/80 dark:bg-rose-900 text-rose-900 dark:text-rose-200 px-1.5 py-0.2 rounded shrink-0">
                        URGENT ({criticalBonds.length})
                      </span>
                    </div>
                    <p className="text-[9.5px] text-rose-700 dark:text-rose-300 leading-tight mb-1">
                      {criticalBonds.length} guarantee(s) expired or expiring &lt; 45 days. Action required!
                    </p>
                    <div className="flex flex-wrap gap-1 mt-auto pt-0.5 border-t border-rose-200/50 dark:border-rose-900/40 text-[9px]">
                      {criticalBonds.slice(0, 2).map((b, bIdx) => (
                        <span key={bIdx} className="bg-white/90 dark:bg-slate-900/80 px-1 py-0.1 rounded text-[8.5px] font-bold text-slate-700 dark:text-slate-200 truncate max-w-full">
                          {b.type}: ETB {new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(b.amount)}
                        </span>
                      ))}
                      {criticalBonds.length > 2 && (
                        <span className="text-[8.5px] font-extrabold text-rose-600 dark:text-rose-400 self-center">
                          +{criticalBonds.length - 2} more
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Alert Card 2: Timeline / Milestone */}
                {isNearingCompletionAlert && (
                  <div className="bg-gradient-to-r from-amber-50 to-amber-100/60 dark:from-amber-950/30 dark:to-amber-900/30 border-l-3 border-amber-500 rounded-lg p-2 shadow-2xs flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="text-[10px] font-black uppercase text-amber-900 dark:text-amber-300 truncate">
                          Milestone / Timeline Warning
                        </span>
                      </div>
                      <span className="text-[8px] font-black uppercase bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 px-1.5 py-0.2 rounded shrink-0">
                        SCHEDULE
                      </span>
                    </div>
                    <p className="text-[10.5px] font-extrabold text-slate-800 dark:text-slate-100 leading-tight">
                      {daysToCompletion <= 0 ? `Overdue by ${Math.abs(daysToCompletion)} days!` : `Completion in ${daysToCompletion} days`}
                    </p>
                    <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-auto pt-0.5 border-t border-amber-200/50 dark:border-amber-900/40">
                      Scheduled End Date: <strong className="text-slate-700 dark:text-slate-200">{estimatedCompletionDate.toLocaleDateString()}</strong>
                    </p>
                  </div>
                )}

                {/* Alert Card 3: Critical Slippage */}
                {hasSignificantPhysicalSlippage && (
                  <div className="bg-gradient-to-r from-orange-50 to-rose-50 dark:from-orange-950/30 dark:to-rose-950/30 border-l-3 border-orange-500 rounded-lg p-2 shadow-2xs flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <TrendingDown className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span className="text-[10px] font-black uppercase text-orange-900 dark:text-orange-300 truncate">
                          Critical Physical Slippage &gt; 15%
                        </span>
                      </div>
                      <span className="text-[8.5px] font-black text-rose-600 dark:text-rose-400 shrink-0">
                        -{physicalSlippageVal.toFixed(1)}% Gap
                      </span>
                    </div>
                    <p className="text-[10px] font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                      Lagging by {physicalSlippageVal.toFixed(1)}% vs {evmMetrics.planLabel || 'Plan'}
                    </p>
                    <div className="flex items-center justify-between text-[9px] text-slate-600 dark:text-slate-300 mt-auto pt-0.5 border-t border-orange-200/50 dark:border-orange-900/40">
                      <span>Actual: <strong className="font-bold text-slate-900 dark:text-white">{project.physicalProgress.toFixed(1)}%</strong></span>
                      <span>Plan: <strong className="font-bold text-orange-600 dark:text-orange-400">{evmMetrics.plannedPct.toFixed(1)}%</strong></span>
                    </div>
                  </div>
                )}

              </div>
            )}
          </div>
        );
      })()}



      {/* Three prominent Master Gauges */}
      <section className="grid grid-cols-3 gap-3 sm:gap-5 max-w-5xl mx-auto w-full my-3 sm:my-4">
        {/* Physical progress gauge */}
        <div className="relative group w-full">
          <CircularGauge 
            value={project.physicalProgress} 
            label="Project Progress" 
            kpiCode="G1"
            kpiScore={getKpiGoalScore('G1')}
            onKpiClick={() => onSwitchTab && onSwitchTab('seriesEditor')}
            variant="master"
          />
          {/* Inline Editor (Allowed for Supervision Consultant approver, ERA editor, ERA Approver, and PMO admin only when project is not closed) */}
          {!isClosed && canEditProgressGauge && (
            <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 flex flex-col items-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-2xl shadow-xl transition-all duration-200 z-20 gap-1 text-[10px] min-w-[180px]">
              <div className="flex items-center justify-center gap-1.5 w-full">
                <input 
                  type="number"
                  step="0.01"
                  min={lastActualInfo.lastValue !== null ? lastActualInfo.lastValue : 0}
                  max={100}
                  value={physicalInput}
                  onChange={(e) => {
                    setPhysicalInput(e.target.value);
                    if (progressError) setProgressError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyPhysical();
                  }}
                  className="w-16 border rounded-lg text-center px-1.5 py-0.5 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 font-bold text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 text-[12px]"
                  placeholder="0.00"
                />
                <span className="font-bold text-slate-400 text-[12px]">%</span>
                <button 
                  onClick={handleApplyPhysical}
                  className="bg-blue-600 dark:bg-blue-500 hover:bg-blue-700 text-white font-bold px-2.5 py-0.5 rounded-lg transition shadow-xs cursor-pointer active:scale-95 text-[12px]"
                >
                  Set
                </button>
              </div>
              <div className="flex items-center justify-between w-full px-1 text-[9px] text-slate-500 dark:text-slate-400 font-medium">
                <span>Month: <strong className="text-slate-700 dark:text-slate-200">{currentMonthKey}</strong></span>
                {lastActualInfo.lastValue !== null && (
                  <span>Min: <strong className="text-slate-700 dark:text-slate-200">{lastActualInfo.lastValue.toFixed(2)}%</strong></span>
                )}
              </div>
              {progressError && (
                <div className="text-[9px] text-rose-600 dark:text-rose-400 font-semibold text-center leading-tight bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-1 rounded-md mt-0.5 max-w-[220px]">
                  {progressError}
                </div>
              )}
              {progressSuccess && (
                <div className="text-[9px] text-emerald-600 dark:text-emerald-400 font-semibold text-center leading-tight bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 p-1 rounded-md mt-0.5 max-w-[220px]">
                  {progressSuccess}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Elapsed Time gauge */}
        <CircularGauge 
          value={elapsed} 
          label="Elapsed Time" 
          isElapsed
          kpiCode="G4"
          kpiScore={getKpiGoalScore('G4')}
          onKpiClick={() => onSwitchTab && onSwitchTab('progressPlanEditor')}
          variant="master"
        />

        {/* Progress vs Elapsed Gauge */}
        <CircularGauge 
          value={ratio} 
          label="Progress Vs Elapsed Time" 
          kpiCode="G2"
          kpiScore={getKpiGoalScore('G2')}
          onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          variant="master"
        />
      </section>

      {/* SECTION A: EXECUTIVE PERFORMANCE INDICATORS (CPI & SPI CONTROL ENGINE) */}
      <section className="bg-gradient-to-br from-slate-900 via-slate-850 to-indigo-950 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 text-white p-2.5 sm:p-3 rounded-lg shadow-sm border border-slate-800 text-[12px]">
        {/* CPI & SPI Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-0">
          {/* 1. CPI Card */}
          <div className={`p-2.5 sm:p-3 rounded-lg border flex flex-col justify-between transition-all ${
            CPI >= 1.0 
              ? 'bg-emerald-950/40 border-emerald-500/40 shadow-emerald-950/20' 
              : CPI >= 0.90 
                ? 'bg-amber-950/40 border-amber-500/40' 
                : 'bg-rose-950/40 border-rose-500/50 shadow-rose-950/30'
          }`}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">CPI (Cost Performance Index)</span>
              </div>
              <span className={`px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full border ${
                CPI >= 1.0 
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' 
                  : CPI >= 0.90 
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
              }`}>
                {CPI >= 1.0 ? 'Under Budget' : CPI >= 0.90 ? 'Borderline' : 'Over Budget Risk'}
              </span>
            </div>

            <div className="my-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white">{CPI.toFixed(3)}</span>
              <div className="flex items-center text-[11px] font-bold">
                {CPI >= 1.0 ? (
                  <span className="text-emerald-400 flex items-center"><TrendingUp className="w-3.5 h-3.5 mr-0.5" /> Efficient</span>
                ) : (
                  <span className="text-rose-400 flex items-center"><TrendingDown className="w-3.5 h-3.5 mr-0.5" /> {((1 - CPI) * 100).toFixed(2)}% Deficit</span>
                )}
              </div>
            </div>
          </div>

          {/* 2. SPI Card */}
          <div className={`p-2.5 sm:p-3 rounded-lg border flex flex-col justify-between transition-all ${
            SPI >= 1.0 
              ? 'bg-emerald-950/40 border-emerald-500/40 shadow-emerald-950/20' 
              : SPI >= 0.90 
                ? 'bg-amber-950/40 border-amber-500/40' 
                : 'bg-rose-950/40 border-rose-500/50 shadow-rose-950/30'
          }`}>
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">SPI (Schedule Performance Index)</span>
              </div>
              <span className={`px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full border ${
                SPI >= 1.0 
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' 
                  : SPI >= 0.90 
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
              }`}>
                {SPI >= 1.0 ? 'Ahead of Schedule' : SPI >= 0.90 ? 'Minor Time Lag' : 'Critical Delay'}
              </span>
            </div>

            <div className="my-1 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white">{SPI.toFixed(3)}</span>
              <div className="flex items-center text-[11px] font-bold">
                {SPI >= 1.0 ? (
                  <span className="text-emerald-400 flex items-center"><TrendingUp className="w-3.5 h-3.5 mr-0.5" /> Ahead</span>
                ) : (
                  <span className="text-rose-400 flex items-center"><TrendingDown className="w-3.5 h-3.5 mr-0.5" /> {Math.abs(SV_pct).toFixed(2)}% Lag</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B: CONTRACTUAL PAYMENT MATURITY & UNPAID CLAIMS SUMMARY */}
      <section className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5 sm:p-3 rounded-lg shadow-2xs">
        {/* Maturity Summary Indicators Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-0">
          {/* 1. Matured Overdue Unpaid Claims (> 56 Days) - CRITICAL CARD */}
          <div className={`p-2.5 rounded-lg border flex flex-col justify-between transition-all ${
            maturedIpcCount > 0 
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-900/60 shadow-2xs' 
              : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700/60'
          }`}>
            <div>
              <div className="flex justify-between items-start">
                <span className="text-[10.5px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Matured Overdue Payments
                </span>
                <span className={`text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full border ${
                  maturedIpcCount > 0 
                    ? 'bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 animate-pulse' 
                    : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                }`}>
                  {maturedIpcCount > 0 ? `${maturedIpcCount} IPC Overdue` : 'Zero Overdue'}
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5"></span>

              <div className="mt-1">
                <span className="text-base sm:text-lg font-black font-mono text-rose-700 dark:text-rose-400 block">
                  {formatAccounting(maturedUnpaidCombined, 'Br.')}
                </span>
                <div className="flex gap-2 text-[10px] font-mono font-semibold text-rose-600/90 dark:text-rose-300/80 mt-0.5">
                  <span>ETB: {formatAccounting(maturedUnpaidEtbSum, '')}</span>
                  {maturedUnpaidUsdSum > 0 ? (
                    <span>• USD: ${maturedUnpaidUsdSum.toLocaleString()}</span>
                  ) : (
                    <span>• 100% ETB Only</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-1.5 pt-0.5 border-t border-rose-200/60 dark:border-rose-900/40 text-[9px] text-rose-700 dark:text-rose-400 font-medium">
            </div>
          </div>

          {/* 2. Unpaid Claims Within Maturity Window (<= 56 Days) */}
          <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start">
                <span className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Within Maturity Window
                </span>
                <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                  {withinMaturityIpcCount} IPC Pending
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5"></span>

              <div className="mt-1">
                <span className="text-base sm:text-lg font-black font-mono text-amber-700 dark:text-amber-300 block">
                  {formatAccounting(withinMaturityUnpaidCombined, 'Br.')}
                </span>
                <div className="flex gap-2 text-[10px] font-mono font-semibold text-amber-600/90 dark:text-amber-300/80 mt-0.5">
                  <span>ETB: {formatAccounting(withinMaturityUnpaidEtbSum, '')}</span>
                  {withinMaturityUnpaidUsdSum > 0 ? (
                    <span>• USD: ${withinMaturityUnpaidUsdSum.toLocaleString()}</span>
                  ) : (
                    <span>• 100% ETB Only</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-1.5 pt-0.5 border-t border-amber-200/60 dark:border-amber-900/40 text-[9px] text-amber-700 dark:text-amber-400 font-medium">
            </div>
          </div>

          {/* 3. Total Unpaid Certified Balance */}
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start">
                <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
                  Total Outstanding Balance
                </span>
                <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  {unpaidIpcCount} / {totalIpcCount} Unpaid
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5"></span>

              <div className="mt-1">
                <span className="text-base sm:text-lg font-black font-mono text-slate-800 dark:text-white block">
                  {formatAccounting(totalUnpaidCombined, 'Br.')}
                </span>
                <div className="flex gap-2 text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-400 mt-0.5">
                  <span>ETB: {formatAccounting(totalUnpaidEtbSum, '')}</span>
                  {totalUnpaidUsdSum > 0 ? (
                    <span>• USD: ${totalUnpaidUsdSum.toLocaleString()}</span>
                  ) : (
                    <span>• 100% ETB Only</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-1.5 pt-0.5 border-t border-slate-200 dark:border-slate-800 text-[9.5px] text-slate-500 dark:text-slate-400 font-medium">
              Representing {totalCertifiedCombined > 0 ? ((totalUnpaidCombined / totalCertifiedCombined) * 100).toFixed(2) : '0.00'}% of certified claims.
            </div>
          </div>

          {/* 4. Total Paid Certified Claims */}
          <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start">
                <span className="text-[10.5px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Paid Certified Claims
                </span>
                <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  {paidIpcCount} IPC Paid
                </span>
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5"></span>

              <div className="mt-1">
                <span className="text-base sm:text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 block">
                  {formatAccounting(totalPaidCombined, 'Br.')}
                </span>
                <div className="flex gap-2 text-[10px] font-mono font-semibold text-emerald-600/90 dark:text-emerald-300/80 mt-0.5">
                  <span>ETB: {formatAccounting(totalPaidEtbSum, '')}</span>
                  <span>• USD: ${totalPaidUsdSum.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="mt-1.5 pt-0.5 border-t border-emerald-200/60 dark:border-emerald-900/40 text-[9.5px] text-emerald-700 dark:text-emerald-400 font-medium">
              Settled {totalCertifiedCombined > 0 ? ((totalPaidCombined / totalCertifiedCombined) * 100).toFixed(2) : '0.00'}% of certified claims.
            </div>
          </div>
        </div>
      </section>

      {/* Linked Linear Progress Charts Card (Interconnected with Segment Mapping) */}
      <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-1 border-b border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-emerald-500" />
            <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-zinc-100">
              Linear Progress
            </h3>
          </div>

          {/* Chart View Mode Selector */}
          {hasSpurRoad ? (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/60">
              <button
                type="button"
                onClick={() => setDashboardRoadType('combined')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  activeRoadType === 'combined'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Combined (Main + Spur)
              </button>
              <button
                type="button"
                onClick={() => setDashboardRoadType('main')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  activeRoadType === 'main'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Main Road Only
              </button>
              <button
                type="button"
                onClick={() => setDashboardRoadType('spur')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  activeRoadType === 'spur'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Spur Road Only
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/60 text-[11px] font-bold text-blue-600 dark:text-blue-400">
              Main Road
            </div>
          )}
        </div>

        {/* Linear Layer Station Progress Diagram (0+000 to Project End) */}
        <div className="space-y-2">
          {dashboardProgressChartData.map((item) => (
            <div key={item.id} className="space-y-0.5">
              <div className="flex justify-between items-center text-xs font-bold text-slate-600 dark:text-slate-300 flex-wrap gap-1">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${item.color}`} />
                  {item.name}
                  {activeRoadType === 'combined' ? (
                    <span className="text-[10px] font-normal text-slate-400 font-mono ml-1">
                      (Main: {item.mainKm} Km | Spur: {item.spurKm} Km)
                    </span>
                  ) : (
                    <span className="text-[10px] font-normal text-slate-400 font-mono ml-1">
                      ({item.plottedSegments.length} executed stations)
                    </span>
                  )}
                </span>
                <span className="font-mono tabular-nums">
                  {item.displayExec.toFixed(2)} / {item.displayTarget.toFixed(2)} Km ({item.fillPct.toFixed(2)}%)
                </span>
              </div>

              {/* Full project length track: executed stations colored, unexecuted left blank */}
              <div className="w-full h-4 bg-white dark:bg-slate-900 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 relative">
                {/* Faint station grid lines */}
                {dashboardAxisTicks.map((tick) =>
                  tick.pct > 0 && tick.pct < 100 ? (
                    <div
                      key={`grid-${tick.km}`}
                      className="absolute top-0 bottom-0 w-px bg-slate-200/80 dark:bg-slate-700/60 pointer-events-none"
                      style={{ left: `${tick.pct}%` }}
                    />
                  ) : null
                )}

                {/* Main / Spur road boundary line in combined mode */}
                {spurDividerPct !== null && (
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-emerald-500/80 z-20 pointer-events-none"
                    style={{ left: `${spurDividerPct}%` }}
                    title={`Main Road ends at Km ${formatChainageKm(mainRoadTargetKm)} | Spur Road begins`}
                  />
                )}

                {/* Executed station intervals placed strictly at their chainage */}
                {item.plottedSegments.map((seg) => (
                  <div
                    key={seg.key}
                    className={`absolute top-0 bottom-0 z-10 flex items-center justify-center overflow-hidden border-r border-white/25 transition-opacity hover:opacity-90 ${
                      seg.isSpur ? 'bg-emerald-600 dark:bg-emerald-500' : item.color
                    }`}
                    style={{
                      left: `${seg.leftPct}%`,
                      width: `${Math.max(0.35, seg.widthPct)}%`,
                    }}
                    title={`${item.name} (${seg.isSpur ? 'Spur' : 'Main'}): Km ${seg.fromLabel} – Km ${seg.toLabel} (${seg.lengthKm.toFixed(2)} Km executed)`}
                  >
                    {seg.widthPct >= 7 && (
                      <span className="text-[9px] font-mono font-bold text-white leading-none px-0.5 whitespace-nowrap select-none">
                        {seg.lengthKm.toFixed(seg.lengthKm % 1 === 0 ? 0 : 1)} km
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Project Chainage Axis Scale (0+000 to End of Project) */}
          <div className="pt-1">
            <div className="relative h-5 border-t border-slate-300 dark:border-slate-600">
              {dashboardAxisTicks.map((tick, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === dashboardAxisTicks.length - 1;
                return (
                  <div
                    key={`tick-${tick.km}`}
                    className="absolute top-0 flex flex-col items-center"
                    style={{
                      left: `${tick.pct}%`,
                      transform: isFirst ? 'translateX(0%)' : isLast ? 'translateX(-100%)' : 'translateX(-50%)',
                    }}
                  >
                    <div className="w-px h-1.5 bg-slate-400 dark:bg-slate-500" />
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap leading-tight mt-0.5">
                      {tick.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 mt-1 text-[10px] text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-500 inline-block" />
                  Executed station
                </span>
                {spurDividerPct !== null && (
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Spur executed
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 inline-block" />
                  Blank = Not executed
                </span>
              </div>
              <span className="font-mono tabular-nums">
                Chainage: Km 0+000 &ndash; Km {formatChainageKm(dashboardAxisTargetKm)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-0">
        
        {/* ROW Clearance chart */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-3 sm:p-3.5 rounded-xl shadow-xs space-y-2 min-w-0">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-150">Right-of-Way (ROW) status</span>
              {rowBadgeSummary && (
                <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded border border-blue-200/50 dark:border-blue-700/30 truncate max-w-[200px]" title={rowBadgeSummary}>
                  {rowBadgeSummary}
                </span>
              )}
            </div>
            <div className="relative">
              <select
                value={activeRowMetric}
                onChange={(e) => setSelectedRowMetric(e.target.value)}
                className="bg-slate-50 dark:bg-slate-900 text-[10px] font-bold py-1 px-3 border border-slate-250 dark:border-slate-705 pr-8 rounded-lg appearance-none cursor-pointer text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {availableRowMetrics.map((m, idx) => (
                  <option key={idx} value={m.name}>
                    {m.name} ({Number(m.value || 0).toFixed(2)} {m.unit})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1.5 text-slate-400 pointer-events-none" />
            </div>
          </div>

          <div className="h-48 sm:h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rowChartData} layout="vertical" margin={{ top: 10, right: 35, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100 dark:stroke-slate-700/30" />
                <XAxis type="number" stroke="#94a3b8" tick={{ fontSize: 9 }} />
                <YAxis type="category" dataKey="name" stroke="#94a3b8" hide={true} />
                <Tooltip 
                  formatter={(v: any, name: any) => [
                    v !== null && v !== undefined && !isNaN(Number(v)) ? Number(v).toFixed(2) : '0.00', 
                    name
                  ]} 
                  contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }} 
                />
                <Legend iconSize={10} wrapperStyle={{ fontSize: '10px' }} />
                {isNumericCompare ? (
                  <>
                    {rowLegendSeries[0] && (
                      <Bar dataKey={rowLegendSeries[0].key} name={rowLegendSeries[0].name} fill={rowLegendSeries[0].fill} radius={[0, 6, 6, 0]} isAnimationActive={false}>
                        <LabelList dataKey={rowLegendSeries[0].key} position="right" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? Number(v).toFixed(0) : ''} style={{ fontSize: '8.5px', fill: '#ef4444', fontWeight: 'bold' }} />
                      </Bar>
                    )}
                    {rowLegendSeries[1] && (
                      <Bar dataKey={rowLegendSeries[1].key} name={rowLegendSeries[1].name} fill={rowLegendSeries[1].fill} radius={[0, 6, 6, 0]} isAnimationActive={false}>
                        <LabelList dataKey={rowLegendSeries[1].key} position="right" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? Number(v).toFixed(0) : ''} style={{ fontSize: '8.5px', fill: '#10b981', fontWeight: 'bold' }} />
                      </Bar>
                    )}
                    {rowLegendSeries[2] && (
                      <Bar dataKey={rowLegendSeries[2].key} name={rowLegendSeries[2].name} fill={rowLegendSeries[2].fill} radius={[0, 6, 6, 0]} isAnimationActive={false}>
                        <LabelList dataKey={rowLegendSeries[2].key} position="right" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? Number(v).toFixed(0) : ''} style={{ fontSize: '8.5px', fill: '#f59e0b', fontWeight: 'bold' }} />
                      </Bar>
                    )}
                  </>
                ) : (
                  <>
                    {rowLegendSeries[0] && (
                      <Bar dataKey={rowLegendSeries[0].key} name={rowLegendSeries[0].name} stackId="a" fill={rowLegendSeries[0].fill} radius={rowLegendSeries.length > 1 ? [6, 0, 0, 6] : [6, 6, 6, 6]} isAnimationActive={false}>
                        <LabelList dataKey={rowLegendSeries[0].key} position="center" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? `${Number(v).toFixed(2)} ${rowMetricObj?.unit || 'Km'}` : ''} style={{ fontSize: '8.5px', fill: '#ffffff', fontWeight: 'bold' }} />
                      </Bar>
                    )}
                    {rowLegendSeries[1] && (
                      <Bar dataKey={rowLegendSeries[1].key} name={rowLegendSeries[1].name} stackId="a" fill={rowLegendSeries[1].fill} radius={[0, 6, 6, 0]} isAnimationActive={false}>
                        <LabelList dataKey={rowLegendSeries[1].key} position="center" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? `${Number(v).toFixed(2)} ${rowMetricObj?.unit || 'Km'}` : ''} style={{ fontSize: '8.5px', fill: '#ffffff', fontWeight: 'bold' }} />
                      </Bar>
                    )}
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quantities design vs actual */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-3 sm:p-3.5 rounded-xl shadow-xs space-y-2 min-w-0">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-150">Quantities: Plan vs Completed</span>
              {qtyBadgeSummary && (
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded border border-emerald-200/50 dark:border-emerald-700/30 truncate max-w-[220px]" title={qtyBadgeSummary}>
                  {qtyBadgeSummary}
                </span>
              )}
            </div>
            <div className="relative">
              <select
                value={activeQtyItem}
                onChange={(e) => setSelectedQtyItem(e.target.value)}
                className="bg-slate-50 dark:bg-slate-900 text-[10px] font-bold py-1 px-3 border border-slate-250 dark:border-slate-705 pr-8 rounded-lg appearance-none cursor-pointer text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {availableQuantities.map((q, idx) => (
                  <option key={idx} value={q.name}>{q.name}</option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1.5 text-slate-400 pointer-events-none" />
            </div>
          </div>

          <div className="h-48 sm:h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={qtyChartData} margin={{ top: 15, right: 15, left: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100/50 dark:stroke-slate-700/30" />
                <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 9 }} />
                <YAxis stroke="#94a3b8" width={55} tick={{ fontSize: 9 }} />
                <Tooltip 
                  formatter={(v, name, item) => [
                    `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item?.payload?.unit || ''}`, 
                    name
                  ]} 
                  contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }} 
                />
                <Bar dataKey="Value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                  {qtyChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                  <LabelList 
                    dataKey="Value" 
                    position="top" 
                    formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 }) : '0'} 
                    style={{ fontSize: '8.5px', fill: '#64748b', fontWeight: 'bold' }} 
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Series Bar Chart */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-3 sm:p-3.5 rounded-xl shadow-xs space-y-2 min-w-0">
          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-slate-800 dark:text-zinc-150">Bill Series Progress</span>
            <span className="text-[10px] text-slate-400 font-medium">To-Date Progress %</span>
          </div>

          <div className="h-64 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart 
                data={seriesBarData} 
                layout="vertical" 
                margin={{ top: 10, right: 45, left: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100 dark:stroke-slate-700/30" />
                <XAxis type="number" domain={[0, 100]} stroke="#94a3b8" tick={{ fontSize: 9 }} tickFormatter={(v) => `${Number(v).toFixed(2)}%`} />
                <YAxis 
                  type="category" 
                  dataKey="name" 
                  stroke="#94a3b8" 
                  tick={{ fontSize: 8 }} 
                  width={130}
                />
                <Tooltip 
                  formatter={(v) => [`${parseFloat(v.toString()).toFixed(2)}%`]} 
                  contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }} 
                />
                <Bar dataKey="Progress %" radius={[0, 4, 4, 0]}>
                  {seriesBarData.map((entry, index) => {
                    const colors = [
                      '#4f46e5', // Indigo
                      '#0ea5e9', // Sky
                      '#10b981', // Emerald
                      '#14b8a6', // Teal
                      '#f59e0b', // Amber
                      '#f97316', // Orange
                      '#ef4444', // Red
                      '#8b5cf6', // Purple
                      '#6366f1', // Slate-Indigo
                      '#ec4899', // Pink
                    ];
                    return <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />;
                  })}
                  <LabelList 
                    dataKey="Progress %" 
                    position="right" 
                    dx={4}
                    formatter={(v: any) => `${Number(v).toFixed(2)}%`} 
                    style={{ fontSize: '9px', fill: '#64748b', fontWeight: 'bold' }} 
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Custom Linear Items from Linear Diagram Page */}
        {project.customLinearItems && project.customLinearItems.length > 0 && (
          <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-3 sm:p-4 rounded-xl shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/50 pb-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-zinc-100 uppercase tracking-tight">Custom Linear Milestone Items (Added from Linear Diagram)</h3>
              </div>
              <span className="text-[10px] font-mono bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800">
                {project.customLinearItems.length} Item{project.customLinearItems.length > 1 ? 's' : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {project.customLinearItems.map((item, idx) => (
                <div key={item.id || idx} className="bg-slate-50 dark:bg-slate-850 p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex justify-between items-start">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">{item.name}</span>
                    <span className="text-[9px] font-black uppercase bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded">
                      {item.layer}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-200/50 dark:border-slate-700/50">
                    <span>Station: {item.station}</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">{item.km} Km</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Progress target column chart */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-3 sm:p-3.5 rounded-xl shadow-xs space-y-2 min-w-0">
          <div className="flex flex-col gap-2 border-b border-slate-100 dark:border-slate-700/50 pb-2">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-zinc-150">Progress Comparison</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-semibold">
                  Unit: Km
                </span>
              </div>

              {/* Quick Sync All to Milestone Selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">Sync Period:</span>
                <div className="relative min-w-[140px]">
                  <select
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      setSelectedMonthSource(val);
                      setSelectedQuarterSource(val);
                      setSelectedEfySource(val);
                      setSelectedCumulativeSource(val);
                    }}
                    value={
                      (selectedMonthSource === selectedQuarterSource &&
                       selectedMonthSource === selectedEfySource &&
                       selectedMonthSource === selectedCumulativeSource)
                        ? selectedMonthSource
                        : ''
                    }
                    className="w-full bg-blue-50/80 dark:bg-slate-900 text-[10px] font-bold border border-blue-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 rounded-lg px-2 py-1 pr-6 cursor-pointer appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="" disabled>⚡ Sync All Pillars...</option>
                    <option value="current">Current / Live Active</option>
                    {historyList.map((hist, hIdx) => (
                      <option key={`sync-${hist.id || hIdx}-${hIdx}`} value={hist.id}>
                        {hist.monthLabel} (EFY {hist.efyLabel})
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-blue-500">
                    <ChevronDown className="h-3 w-3" />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {/* 1. Month Source Dropdown */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider">Month</label>
                  <span className="text-[8.5px] font-mono text-slate-400">
                    {selectedMonthSource === 'current' ? 'Live' : (historyList.find(h => h.id === selectedMonthSource)?.monthLabel || 'Archived')}
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={selectedMonthSource}
                    onChange={(e) => setSelectedMonthSource(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-[10px] font-bold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 pr-6 cursor-pointer appearance-none text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="current">Current ({project.progressPlanLabels?.monthLabel || 'Active'})</option>
                    {historyList.map((hist, hIdx) => (
                      <option key={`m-src-${hist.id || hIdx}-${hIdx}`} value={hist.id}>Archived: {hist.monthLabel}</option>
                    ))}
                    <option value="hide">🚫 Hide Month</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400">
                    <ChevronDown className="h-3 w-3" />
                  </div>
                </div>
              </div>

              {/* 2. Quarter Source Dropdown */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider">Quarter</label>
                  <span className="text-[8.5px] font-mono text-slate-400">
                    {selectedQuarterSource === 'current' ? 'Live' : (historyList.find(h => h.id === selectedQuarterSource)?.quarterLabel || 'Archived')}
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={selectedQuarterSource}
                    onChange={(e) => setSelectedQuarterSource(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-[10px] font-bold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 pr-6 cursor-pointer appearance-none text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="current">Current ({project.progressPlanLabels?.quarterLabel || 'Active'})</option>
                    {historyList.map((hist, hIdx) => (
                      <option key={`q-src-${hist.id || hIdx}-${hIdx}`} value={hist.id}>Archived: {hist.quarterLabel || `Qtr (${hist.monthLabel})`}</option>
                    ))}
                    <option value="hide">🚫 Hide Quarter</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400">
                    <ChevronDown className="h-3 w-3" />
                  </div>
                </div>
              </div>

              {/* 3. EFY Source Dropdown */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider">EFY</label>
                  <span className="text-[8.5px] font-mono text-slate-400">
                    {selectedEfySource === 'current' ? `EFY ${project.progressPlanLabels?.efyLabel || 'Live'}` : `EFY ${historyList.find(h => h.id === selectedEfySource)?.efyLabel || ''}`}
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={selectedEfySource}
                    onChange={(e) => setSelectedEfySource(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-[10px] font-bold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 pr-6 cursor-pointer appearance-none text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="current">Current (EFY {project.progressPlanLabels?.efyLabel || 'Active'})</option>
                    {historyList.map((hist, hIdx) => (
                      <option key={`efy-src-${hist.id || hIdx}-${hIdx}`} value={hist.id}>Archived EFY: {hist.efyLabel} ({hist.monthLabel})</option>
                    ))}
                    <option value="hide">🚫 Hide EFY</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400">
                    <ChevronDown className="h-3 w-3" />
                  </div>
                </div>
              </div>

              {/* 4. Cumulative Source Dropdown */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wider">Cumulative</label>
                  <span className="text-[8.5px] font-mono text-slate-400">
                    {selectedCumulativeSource === 'current' ? 'To-Date' : (historyList.find(h => h.id === selectedCumulativeSource)?.monthLabel || 'Archived')}
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={selectedCumulativeSource}
                    onChange={(e) => setSelectedCumulativeSource(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 text-[10px] font-bold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 pr-6 cursor-pointer appearance-none text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="current">Current Cumulative</option>
                    {historyList.map((hist, hIdx) => (
                      <option key={`cum-src-${hist.id || hIdx}-${hIdx}`} value={hist.id}>Archived Cum: {hist.monthLabel} ({hist.contractorTodate !== undefined ? hist.contractorTodate.toFixed(1) : ''} Km)</option>
                    ))}
                    <option value="hide">🚫 Hide Cumulative</option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400">
                    <ChevronDown className="h-3 w-3" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={progressPlanChartData} margin={{ top: 18, right: 15, left: 10, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100/60 dark:stroke-slate-700/30" />
                <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 9, fill: '#64748b' }} />
                <YAxis stroke="#94a3b8" width={45} tick={{ fontSize: 9, fill: '#64748b' }} unit=" Km" />
                <Tooltip 
                  content={({ active, payload, label }) => {
                    if (!active || !payload || !payload.length) return null;
                    const pData = payload[0]?.payload;
                    const cVal = Number(pData?.Contractor ?? 0);
                    const eVal = Number(pData?.ERA ?? 0);
                    const aVal = Number(pData?.Actual ?? 0);
                    const diffEra = aVal - eVal;
                    return (
                      <div className="bg-slate-900/95 backdrop-blur-md text-white p-3 rounded-xl shadow-xl border border-slate-700/60 text-xs min-w-[220px] space-y-2">
                        <div className="border-b border-slate-700 pb-1.5">
                          <div className="font-extrabold text-blue-400 text-xs">{pData?.name || label}</div>
                          {pData?.subLabel && <div className="text-[10px] text-slate-400">{pData.subLabel}</div>}
                        </div>
                        <div className="space-y-1.5 text-[11px]">
                          <div className="flex justify-between items-center text-blue-300">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                              Contractor Plan:
                            </span>
                            <span className="font-mono font-bold">{cVal.toFixed(2)} Km</span>
                          </div>
                          <div className="flex justify-between items-center text-orange-300">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
                              ERA Milestone:
                            </span>
                            <span className="font-mono font-bold">{eVal.toFixed(2)} Km</span>
                          </div>
                          <div className="flex justify-between items-center text-emerald-300 font-extrabold">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                              Actual Completed:
                            </span>
                            <span className="font-mono">{aVal.toFixed(2)} Km</span>
                          </div>
                        </div>
                        {project.lengthKm > 0 && (
                          <div className="pt-1.5 border-t border-slate-800 text-[10px] text-slate-400 flex justify-between">
                            <span>Actual / Total ({project.lengthKm} Km):</span>
                            <span className="font-bold text-emerald-400 font-mono">
                              {((aVal / project.lengthKm) * 100).toFixed(2)}%
                            </span>
                          </div>
                        )}
                        <div className="pt-1 border-t border-slate-800 flex justify-between text-[10px]">
                          <span className="text-slate-400">Actual vs ERA:</span>
                          <span className={`font-mono font-bold ${diffEra >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {diffEra >= 0 ? `+${diffEra.toFixed(2)}` : diffEra.toFixed(2)} Km
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend iconSize={8} wrapperStyle={{ fontSize: '10px' }} />
                <Bar dataKey="Contractor" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="Contractor" position="top" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? `${Number(v).toFixed(2)}` : ''} style={{ fontSize: '8px', fill: '#3b82f6', fontWeight: 'bold' }} />
                </Bar>
                <Bar dataKey="ERA" fill="#f97316" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="ERA" position="top" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? `${Number(v).toFixed(2)}` : ''} style={{ fontSize: '8px', fill: '#ea580c', fontWeight: 'bold' }} />
                </Bar>
                <Bar dataKey="Actual" fill="#10b981" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="Actual" position="top" formatter={(v: any) => v !== null && v !== undefined && Number(v) > 0 ? `${Number(v).toFixed(2)}` : ''} style={{ fontSize: '8px', fill: '#059669', fontWeight: 'bold' }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Row for Annual Progress Accomplishment */}
      <div className="grid grid-cols-1 gap-0">
        
        {/* Annual Physical Progress Chart */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs space-y-1.5 min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-zinc-150 flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-emerald-500" />
              Annual Progress Accomplishment (EFY)
            </span>
            <span className="text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md border border-slate-200/80 dark:border-slate-600">
              Total Project Length: {totalProjectKmForAnnual} Km
            </span>
          </div>

          <div className="h-48 sm:h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={annualChartData} margin={{ top: 15, right: 15, left: 10, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100 dark:stroke-slate-700/30" />
                <XAxis dataKey="name" stroke="#94a3b8" tick={{ fontSize: 9 }} />
                <YAxis stroke="#94a3b8" width={45} tick={{ fontSize: 9 }} unit="%" domain={[0, 'auto']} />
                <Tooltip 
                  formatter={(v: any, name: any, item: any) => {
                    const kmVal = item?.payload?.['Accomplished (Km)'];
                    const pctVal = parseFloat(v);
                    return [`${kmVal} Km (${isNaN(pctVal) ? '0.00' : pctVal.toFixed(2)}%)`, 'Accomplishment'];
                  }} 
                  contentStyle={{ backgroundColor: '#0f172a', border: 'none', borderRadius: '8px', color: '#fff', fontSize: '10px' }}
                />
                <Bar dataKey="Progress (%)" fill="#10b981" radius={[4, 4, 0, 0]}>
                  {annualChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#10b981' : '#3b82f6'} />
                  ))}
                  <LabelList 
                    dataKey="Progress (%)" 
                    content={(props: any) => {
                      const { x, y, width, index, value } = props;
                      const item = props.payload || (index !== undefined ? annualChartData[index] : null);
                      if (!item) return null;
                      
                      const kmVal = item['Accomplished (Km)'];
                      const pctVal = item['Progress (%)'] !== undefined ? item['Progress (%)'] : value;
                      const parsedPct = parseFloat(String(pctVal));
                      const labelStr = `${kmVal !== undefined ? kmVal : '0'} Km (${isNaN(parsedPct) ? '0.00' : parsedPct.toFixed(2)}%)`;
                      
                      return (
                        <text 
                          x={x + width / 2} 
                          y={y - 6} 
                          textAnchor="middle" 
                          className="fill-slate-600 dark:fill-slate-300 font-sans font-extrabold"
                          style={{ fontSize: '8px' }}
                        >
                          {labelStr}
                        </text>
                      );
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Expanded Performance Charts & Core Physical S-Curves */}
      <section className="space-y-0 font-sans text-xs">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
          Core S-Curve & Financial Disbursement Baselines
        </h3>

        {/* Bill Summary & Price Adjustment Cumulative Graph Chart */}
        <BillSummaryPriceAdjChart 
          ipcTracker={project.ipcTracker || []} 
          usdExchangeRate={project.usdExchangeRate} 
        />

        {/* Payment Road-Profile-Style Chart */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs space-y-2 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-150 block">Payment Chart</span>
            </div>
            <span className="text-[10px] font-extrabold uppercase bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 rounded-lg self-start sm:self-auto border border-emerald-100 dark:border-emerald-900/30 font-sans">
              Financial Elevation Map
            </span>
          </div>

          <div className="space-y-2 pt-0.5">
            {paymentChartData.map((entry, index) => {
              const bgColors = [
                'bg-blue-600 dark:bg-blue-500',
                'bg-emerald-600 dark:bg-emerald-500',
                'bg-amber-500 dark:bg-amber-500',
                'bg-rose-500 dark:bg-rose-550',
                'bg-indigo-600 dark:bg-indigo-500',
                'bg-cyan-600 dark:bg-cyan-500',
                'bg-teal-600 dark:bg-teal-500'
              ];
              const progressColor = bgColors[index % bgColors.length];
              const paidPercent = entry['Paid (%)'];
              const amountBirr = entry['Amount (Birr)'];

              return (
                <div key={`ipc-legend-${entry.name || 'e'}-${index}`} className="space-y-1">
                  <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5 font-sans">
                      <span className={`w-2.5 h-2.5 rounded-sm ${progressColor}`} />
                      <span className="text-slate-700 dark:text-zinc-250 truncate max-w-xs">{entry.name}</span>
                    </span>
                    <span className="font-mono text-[10px] flex items-center gap-1.5">
                      <span className="text-slate-700 dark:text-slate-300 font-extrabold">{formatAccounting(amountBirr, 'Br.')}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        {((paidPercent !== undefined && paidPercent !== null && !isNaN(Number(paidPercent))) ? Number(paidPercent) : 0).toFixed(2)}%
                      </span>
                    </span>
                  </div>

                  {/* Horizontal Linear progression bar - Road Profile Style */}
                  <div className="w-full h-4 bg-slate-100 dark:bg-slate-900/80 rounded-lg overflow-hidden border border-slate-200/40 dark:border-slate-800 relative shadow-inner">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (paidPercent !== undefined && paidPercent !== null && !isNaN(Number(paidPercent))) ? Number(paidPercent) : 0)}%` }}
                      transition={{ duration: 1 }}
                      className={`h-full ${progressColor} opacity-95 relative rounded-l-md transition-all duration-300`}
                    />

                    {/* Milestone / Ticks Overlay */}
                    <div className="absolute inset-0 flex justify-between px-3 pointer-events-none select-none text-[8px] font-bold text-slate-400 dark:text-slate-500/80 items-center">
                      <span className="mix-blend-difference">0%</span>
                      <span className="mix-blend-difference border-l border-dotted border-slate-300 dark:border-slate-700/40 h-full flex items-center pl-1">25%</span>
                      <span className="mix-blend-difference border-l border-dotted border-slate-300 dark:border-slate-700/40 h-full flex items-center pl-1">50%</span>
                      <span className="mix-blend-difference border-l border-dotted border-slate-300 dark:border-slate-700/40 h-full flex items-center pl-1">75%</span>
                      <span className="mix-blend-difference border-l border-dotted border-slate-300 dark:border-slate-700/40 h-full flex items-center pl-1">100%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* S-Curve Chart (Now beautifully placed as the bottom-most full-width chart option) */}
        <div className="bg-white dark:bg-slate-800 border border-slate-150 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs space-y-2 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-slate-800 dark:text-zinc-150 block">Cumulative S-Curve Performance</span>
            </div>
            <span className="text-[10px] font-extrabold uppercase bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 rounded-lg self-start sm:self-auto border border-emerald-105 dark:border-emerald-900/30">
              Live S-Curve Map
            </span>
          </div>

          <div className="h-72 sm:h-80 w-full min-w-0">
            {sCurveChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center p-4 space-y-1.5">
                <Activity className="w-7 h-7 text-emerald-500 opacity-60" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">No Monthly Baseline Curve Points Defined</p>
                <p className="text-[10.5px] text-slate-500 max-w-sm">Monthly physical progress targets will populate here automatically once configured.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sCurveChartData} margin={{ top: 15, right: 25, left: 15, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-100 dark:stroke-slate-700/30" />
                  <XAxis dataKey="name" tick={{ fontSize: 9 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 9 }} stroke="#94a3b8" width={45} domain={[0, 100]} unit="%" />
                  <Tooltip 
                    formatter={(val: any) => [val !== null && val !== undefined ? `${Number(val).toFixed(2)}%` : 'N/A']}
                    contentStyle={{ 
                      backgroundColor: '#0f172a', 
                      borderRadius: '12px', 
                      border: 'none', 
                      color: '#fff',
                      fontSize: '11px',
                      boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
                    }} 
                  />
                  <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: '11px' }} />
                  <Line 
                    name="Original Plan (%)"
                    type="monotone" 
                    dataKey="Original Plan (%)" 
                    stroke="#f59e0b" 
                    strokeDasharray="5 5"
                    strokeWidth={2.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                    activeDot={{ r: 5, fill: '#f59e0b' }}
                  />
                  <Line 
                    name="Revised Plan (%)"
                    type="monotone" 
                    dataKey="Revised Plan (%)" 
                    stroke="#2563eb" 
                    strokeDasharray="3 3"
                    strokeWidth={2.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                    activeDot={{ r: 5, fill: '#2563eb' }}
                  />
                  <Line 
                    name="To-Date Actual (%)"
                    type="monotone" 
                    dataKey="To-Date Actual (%)" 
                    stroke="#10b981" 
                    strokeWidth={3.5} 
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                    activeDot={{ r: 5, fill: '#10b981' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* ERA Key Performance Indicators Gauges (Placed directly below Cumulative S-Curve Performance chart) */}
      <section className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-blue-500" />
          ERA Key Performance Indicators
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 sm:gap-2.5">
          {/* Cost Gauge */}
          <CircularGauge 
            value={costOverrun} 
            label="Cost Overrun" 
            max={100} 
            isCost 
            kpiCode="G3"
            kpiScore={getKpiGoalScore('G3')}
            onKpiClick={() => onSwitchTab && onSwitchTab('seriesEditor')}
          />

          {/* Time Gauge */}
          <CircularGauge 
            value={timeOverrun} 
            label="Time Overrun" 
            max={100} 
            isCost 
            kpiCode="G4"
            kpiScore={getKpiGoalScore('G4')}
            onKpiClick={() => onSwitchTab && onSwitchTab('workProgram')}
          />

          {/* Quality Gauge */}
          <CircularGauge 
            value={kpiScores.quality} 
            label="Quality Management" 
            kpiCode="G5"
            kpiScore={getKpiGoalScore('G5')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />

          {/* Design Gauge */}
          <CircularGauge 
            value={kpiScores.design} 
            label="Design Management" 
            kpiCode="G6"
            kpiScore={getKpiGoalScore('G6')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />

          {/* Claims Gauge */}
          <CircularGauge 
            value={kpiScores.claims} 
            label="Claim & Dispute" 
            kpiCode="G7"
            kpiScore={getKpiGoalScore('G7')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />

          {/* Risk (G8) Custom Gauge Card */}
          <div 
            onClick={() => onSwitchTab && onSwitchTab('risks')}
            className={`col-span-2 sm:col-span-2 md:col-span-2 flex flex-col justify-between bg-white dark:bg-slate-800 p-2.5 sm:p-3 rounded-xl border border-slate-100 dark:border-slate-700/50 shadow-2xs hover:shadow-xs transition-all duration-300 w-full cursor-pointer hover:border-blue-400 dark:hover:border-blue-500 relative overflow-hidden group min-h-[160px] sm:min-h-[185px] ${
              hasHighValueRisk 
                ? 'animate-[pulse_1.8s_infinite] shadow-[0_0_12px_rgba(239,68,68,0.2)] border-rose-300 dark:border-rose-900/50 bg-rose-500/[0.02]' 
                : ''
            }`}
            title="Click to view & manage full Risk Register"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-slate-50/50 to-transparent dark:from-slate-700/10 dark:to-transparent pointer-events-none" />
            
            <div className="w-full flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-1 mb-0.5">
              <span className="text-[9.5px] sm:text-[10.5px] font-black uppercase text-slate-800 dark:text-slate-100 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>Risk Management (G8)</span>
              </span>
              <span className="text-[8.5px] font-extrabold text-rose-600 dark:text-rose-400 uppercase bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.2 rounded border border-rose-200 dark:border-rose-900/40">
                Top 3 Critical Risks
              </span>
            </div>

            {/* Vertical Layout: Top 3 Critical Risks AT THE TOP of the Gauge */}
            <div className="flex flex-col gap-2 flex-1 w-full justify-between my-0.5">
              {/* 1. TOP SECTION: Top 3 Critical Risks List */}
              <div className="flex flex-col gap-1 text-left w-full">
                <AnimatePresence mode="wait">
                  <motion.div 
                    key={topCriticalRisks.map(r => `${r.id}-${r.probability * r.impact}`).join('_')}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                    className="flex flex-col gap-1 w-full"
                  >
                    {topCriticalRisks.length > 0 ? (
                      topCriticalRisks.map((risk, index) => {
                        const score = risk.probability * risk.impact;
                        const isHigh = score >= 15;
                        const isMedium = score >= 9;
                        return (
                          <div 
                            key={risk.id || index}
                            className="flex items-center justify-between gap-1 bg-slate-50/80 dark:bg-slate-900/60 px-1.5 py-0.5 rounded border border-slate-100 dark:border-slate-700/40 w-full transition-all duration-300"
                          >
                            <div className="min-w-0 flex-1 flex items-center gap-1">
                              <span className="text-[8.5px] font-black text-slate-400 shrink-0">#{index + 1}</span>
                              <div className="min-w-0 flex-1 text-[9px] leading-snug truncate">
                                <strong className="text-slate-900 dark:text-slate-100 font-extrabold">{risk.category}:</strong>{' '}
                                <span className="text-slate-600 dark:text-slate-300 font-medium">{risk.description}</span>
                              </div>
                            </div>
                            <span className={`text-[8px] font-black px-1 py-0.1 rounded shrink-0 leading-none ${
                              isHigh 
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-400/30' 
                                : isMedium 
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-400/30'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-400/30'
                            }`}>
                              Score: {score}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-[9px] text-slate-400 italic py-1 text-center bg-slate-50 dark:bg-slate-900/40 rounded">
                        No active critical risks registered
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* 2. BOTTOM SECTION: Circular Gauge visual (located underneath the top 3 risks) */}
              <div className="flex flex-col items-center justify-center w-full pt-1">
                <motion.div 
                  key={`risk-gauge-${kpiScores.risk}`}
                  initial={{ scale: 0.95, opacity: 0.85 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.45, ease: [0.34, 1.56, 0.64, 1] }}
                  className="w-full max-w-[108px] sm:max-w-[128px] aspect-square relative flex items-center justify-center mx-auto"
                >
                  <CircularGauge 
                    value={kpiScores.risk} 
                    label="" 
                    kpiCode="G8"
                    kpiScore={getKpiGoalScore('G8')}
                    variant="compact"
                  />
                </motion.div>
              </div>
            </div>

            <div className="w-full text-right text-[8px] font-bold text-slate-400 group-hover:text-blue-500 transition-colors pt-0.5 border-t border-slate-100 dark:border-slate-700/40">
              Click to view & manage Risk Register ➔
            </div>
          </div>

          {/* ESOHS Gauge */}
          <CircularGauge 
            value={kpiScores.esohs} 
            label="ESOHS Management" 
            kpiCode="G9"
            kpiScore={getKpiGoalScore('G9')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />

          {/* ROW Gauge */}
          <CircularGauge 
            value={kpiScores.row} 
            label="ROW Management" 
            kpiCode="G10"
            kpiScore={getKpiGoalScore('G10')}
            onKpiClick={() => onSwitchTab && onSwitchTab('rowEditor')}
          />

          {/* Stakeholder Gauge */}
          <CircularGauge 
            value={kpiScores.stake} 
            label="Stakeholder Management" 
            kpiCode="G11"
            kpiScore={getKpiGoalScore('G11')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />

          {/* Contract Gauge */}
          <CircularGauge 
            value={kpiScores.contract} 
            label="Contract Compliance" 
            kpiCode="G12"
            kpiScore={getKpiGoalScore('G12')}
            onKpiClick={() => onSwitchTab && onSwitchTab('kpiEditor')}
          />
        </div>
      </section>



      {/* Drag & Drop Upload gallery */}
      <section className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700/60 p-2.5 sm:p-3 rounded-lg shadow-2xs space-y-2.5">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 dark:border-slate-700 pb-1.5">
          <span className="font-bold text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <ImageIcon className="w-4 h-4 text-emerald-500 animate-pulse" />
            <span>Field Engineering Image Gallery</span>
            {galleryImages.length > 0 && (
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                {galleryImages.length} {galleryImages.length === 1 ? 'Photo' : 'Photos'}
              </span>
            )}
          </span>
          <div className="flex items-center gap-1.5">
            {galleryImages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxShowGrid(galleryImages.length > 1);
                  setSelectedImageIndex(0);
                }}
                className="flex items-center gap-1 text-2xs bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 px-2 py-0.5 rounded-lg font-extrabold transition cursor-pointer"
                title="View all uploaded photos in Full Screen"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Screen ({galleryImages.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearImages}
              disabled={galleryImages.length === 0}
              className="flex items-center gap-1 text-2xs bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/20 dark:text-rose-455 px-2 py-0.5 rounded-lg font-extrabold transition disabled:opacity-50 cursor-pointer"
            >
              Clear Gallery
            </button>
          </div>
        </div>

        {/* Drag Drop Input Section */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDraggingGallery) setIsDraggingGallery(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingGallery(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingGallery(false);
            if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              void processImageFiles(e.dataTransfer.files);
            }
          }}
          className={`border-2 border-dashed rounded-lg p-2.5 sm:p-3 text-center transition duration-150 relative ${
            isDraggingGallery
              ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
              : 'border-slate-200 dark:border-slate-700 hover:border-blue-500'
          }`}
        >
          <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1" />
          <span className="font-semibold block text-xs">
            {isUploadingImages ? 'Processing & uploading selected photos...' : 'Drag and drop single or multiple site photos here, or click to select'}
          </span>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            Supports PNG, JPG, WebP formats · Multi-file selection supported · Click any photo to make Full Screen
          </span>
          <input 
            type="file" 
            accept="image/*"
            multiple
            onChange={handleImageChange}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </div>

        {galleryNotice && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
            <span>{galleryNotice}</span>
            <button
              type="button"
              onClick={() => setGalleryNotice(null)}
              className="p-0.5 hover:bg-amber-200/50 rounded cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Responsive Multi-Photo Grid */}
        {galleryImages.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {galleryImages.map((item, idx) => {
              const isBroken = Boolean(failedImageKeys[item.uid]);
              return (
                <div
                  key={item.uid}
                  className="relative group aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xs cursor-pointer transition-shadow hover:shadow-md"
                  onClick={() => {
                    setLightboxShowGrid(false);
                    setSelectedImageIndex(idx);
                  }}
                  title={`Photo ${idx + 1} of ${galleryImages.length} — Click to make full screen`}
                >
                  {isBroken ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-slate-100 dark:bg-slate-900 text-slate-500">
                      <AlertTriangle className="w-5 h-5 text-amber-500 mb-1" />
                      <span className="text-[10px] font-semibold leading-tight">Preview unavailable</span>
                    </div>
                  ) : (
                    <img 
                      src={item.src} 
                      alt={`Field site photo ${idx + 1}`}
                      loading="eager"
                      decoding="async"
                      onError={() =>
                        setFailedImageKeys((prev) => (prev[item.uid] ? prev : { ...prev, [item.uid]: true }))
                      }
                      className="w-full h-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  )}

                  {/* Photo Index Badge & Hover Full-Screen Callout */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25 opacity-100 sm:opacity-90 group-hover:opacity-100 transition-opacity flex items-end justify-between p-1.5 pointer-events-none">
                    <span className="text-[10px] font-extrabold text-white bg-black/60 px-1.5 py-0.5 rounded">
                      #{idx + 1}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="w-3 h-3" />
                      Full Screen
                    </span>
                  </div>

                  {/* Quick Full Screen Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxShowGrid(false);
                      setSelectedImageIndex(idx);
                    }}
                    className="absolute top-1.5 left-1.5 p-1 bg-black/65 hover:bg-blue-600 text-white rounded-md opacity-90 sm:opacity-0 group-hover:opacity-100 transition z-10 cursor-pointer"
                    title="Make Full Screen"
                    aria-label="Make Full Screen"
                  >
                    <Maximize2 className="w-3 h-3" />
                  </button>
                  
                  {/* Remove button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveImage(item.originalIndex);
                    }}
                    className="absolute top-1.5 right-1.5 p-1 bg-black/65 hover:bg-rose-600 text-white rounded-md opacity-90 sm:opacity-0 group-hover:opacity-100 transition z-10 cursor-pointer"
                    title="Remove image"
                    aria-label="Remove image"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {galleryImages.length === 0 && (
          <p className="text-center text-xs text-slate-400 font-medium py-1.5">
            No site photos uploaded. Upload photos to document physical construction developments.
          </p>
        )}
      </section>

      {/* Full-Screen Image Lightbox Modal (Portaled to document.body so viewport full-screen is never clipped) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {selectedImageIndex !== null && galleryImages[selectedImageIndex] && (
              <motion.div
                ref={lightboxRef}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-slate-950/95 backdrop-blur-md z-[9999] flex flex-col w-screen h-screen select-none"
              >
                {/* Top Full-Screen Viewer Toolbar */}
                <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-black/40 text-white">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-blue-600/80 text-white">
                        {lightboxShowGrid
                          ? `All ${galleryImages.length} Photos`
                          : `Photo ${selectedImageIndex + 1} of ${galleryImages.length}`}
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                        {project.name}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                      Contract #{project.id} · Click image to toggle zoom · Use ← → keys to navigate, Esc to close
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {galleryImages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLightboxShowGrid((g) => !g)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                          lightboxShowGrid
                            ? 'bg-blue-600 text-white'
                            : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                        title={lightboxShowGrid ? 'Switch to Single Photo View' : 'View All Photos Grid'}
                      >
                        <LayoutGrid className="w-4 h-4" />
                        <span className="hidden md:inline">{lightboxShowGrid ? 'Single View' : 'All Photos'}</span>
                      </button>
                    )}
                    {!lightboxShowGrid && (
                      <>
                        <button
                          type="button"
                          onClick={() => setZoomLevel((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                          className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition cursor-pointer"
                          title="Zoom Out (-)"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomLevel(1)}
                          className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-mono font-bold transition cursor-pointer"
                          title="Reset Zoom to Fit Screen"
                        >
                          {Math.round(zoomLevel * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                          className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition cursor-pointer"
                          title="Zoom In (+)"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                        {zoomLevel !== 1 && (
                          <button
                            type="button"
                            onClick={() => setZoomLevel(1)}
                            className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition cursor-pointer"
                            title="Reset Fit"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void toggleBrowserFullscreen()}
                      className="p-2 bg-white/10 hover:bg-blue-600 text-white rounded-lg transition cursor-pointer hidden sm:flex items-center gap-1"
                      title={isBrowserFullscreen ? 'Exit Browser Full Screen' : 'Enter Browser Full Screen'}
                    >
                      {isBrowserFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>

                    {!lightboxShowGrid && (
                      <a
                        href={galleryImages[selectedImageIndex].src}
                        download={`Field_Site_Photo_${project.id || 'ERA'}_${selectedImageIndex + 1}.jpg`}
                        className="p-2 bg-white/10 hover:bg-emerald-600 text-white rounded-lg transition cursor-pointer"
                        title="Download Photo"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={closeLightbox}
                      className="p-2 bg-white/10 hover:bg-rose-600 text-white rounded-lg transition cursor-pointer ml-1"
                      title="Close Full Screen (Esc)"
                      aria-label="Close Full Screen"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Main Center Stage: Either Multi-Photo Contact Sheet Grid or Single Full-Screen Photo */}
                {lightboxShowGrid ? (
                  <div className="flex-1 min-h-0 w-full overflow-y-auto p-4 sm:p-6">
                    <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {galleryImages.map((imgItem, idx) => (
                        <button
                          key={`lightbox-grid-${imgItem.uid}`}
                          type="button"
                          onClick={() => {
                            setSelectedImageIndex(idx);
                            setLightboxShowGrid(false);
                          }}
                          className={`group relative aspect-[4/3] rounded-xl overflow-hidden border-2 bg-black/40 transition cursor-pointer ${
                            idx === selectedImageIndex
                              ? 'border-blue-500 ring-2 ring-blue-400/50'
                              : 'border-white/15 hover:border-white/40'
                          }`}
                        >
                          <img
                            src={imgItem.src}
                            alt={`Field site photo ${idx + 1}`}
                            className="w-full h-full object-contain bg-black/60 group-hover:scale-[1.02] transition-transform duration-200"
                          />
                          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                            <span className="text-xs font-bold text-white bg-black/75 px-2 py-0.5 rounded-md">
                              Photo #{idx + 1}
                            </span>
                            <span className="text-[11px] font-semibold text-white bg-blue-600/85 px-2 py-0.5 rounded-md opacity-0 group-hover:opacity-100 transition-opacity">
                              Focus
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex-1 min-h-0 w-full relative flex items-center justify-center p-3 sm:p-6 overflow-auto"
                    onClick={(e) => {
                      if (e.target === e.currentTarget) {
                        closeLightbox();
                      }
                    }}
                  >
                    {/* Navigation Left */}
                    {selectedImageIndex > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedImageIndex(selectedImageIndex - 1);
                        }}
                        className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 p-3 bg-black/55 hover:bg-black/80 text-white rounded-full border border-white/15 transition cursor-pointer z-20 shadow-lg"
                        title="Previous Image (←)"
                        aria-label="Previous Image"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                    )}

                    {/* Navigation Right */}
                    {selectedImageIndex < galleryImages.length - 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedImageIndex(selectedImageIndex + 1);
                        }}
                        className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 p-3 bg-black/55 hover:bg-black/80 text-white rounded-full border border-white/15 transition cursor-pointer z-20 shadow-lg"
                        title="Next Image (→)"
                        aria-label="Next Image"
                      >
                        <ChevronRight className="w-6 h-6" />
                      </button>
                    )}

                    {imageLoadError ? (
                      <div className="flex flex-col items-center justify-center gap-3 p-8 rounded-2xl bg-slate-900/90 border border-white/15 text-slate-200 max-w-md text-center">
                        <AlertTriangle className="w-10 h-10 text-amber-400" />
                        <p className="text-sm font-bold">Unable to display this image preview</p>
                        <p className="text-xs text-slate-400">
                          The photo format may be unsupported or the file data was incomplete. Try re-uploading the image as PNG, JPG, or WebP.
                        </p>
                      </div>
                    ) : (
                      <img
                        key={galleryImages[selectedImageIndex].uid}
                        src={galleryImages[selectedImageIndex].src}
                        alt={`Field site photo ${selectedImageIndex + 1}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomLevel((z) => (z === 1 ? 1.75 : 1));
                        }}
                        onError={() => setImageLoadError(true)}
                        style={
                          zoomLevel === 1
                            ? undefined
                            : {
                                height: `${Math.round(zoomLevel * 78)}vh`,
                                maxWidth: 'none',
                                maxHeight: 'none',
                                width: 'auto'
                              }
                        }
                        className={`rounded-xl shadow-2xl border border-white/15 bg-black/30 object-contain transition-all duration-150 ${
                          zoomLevel === 1
                            ? 'max-w-full max-h-full w-auto h-auto cursor-zoom-in'
                            : 'cursor-zoom-out'
                        }`}
                      />
                    )}
                  </div>
                )}

                {/* Non-overlapping Bottom Thumbnail Navigation Strip */}
                {galleryImages.length > 1 && !lightboxShowGrid && (
                  <div className="shrink-0 px-4 py-2.5 border-t border-white/10 bg-black/50 flex items-center justify-center">
                    <div className="flex items-center gap-2 overflow-x-auto max-w-full px-2 py-1">
                      {galleryImages.map((imgItem, idx) => (
                        <button
                          type="button"
                          ref={idx === selectedImageIndex ? activeThumbRef : undefined}
                          key={`thumb-${imgItem.uid}`}
                          onClick={() => setSelectedImageIndex(idx)}
                          className={`relative w-14 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition cursor-pointer ${
                            idx === selectedImageIndex
                              ? 'border-blue-500 scale-105 shadow-md ring-2 ring-blue-400/50'
                              : 'border-white/15 opacity-60 hover:opacity-100'
                          }`}
                          title={`View Photo ${idx + 1}`}
                        >
                          <img
                            src={imgItem.src}
                            alt={`Thumbnail ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0.5 right-0.5 text-[9px] font-bold text-white bg-black/70 px-1 rounded">
                            {idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Dedicated DLP Detail & Defect Logging Modal (Completed projects only) */}
      {(project.status === 'Completed' || project.status === 'Completed and Closed') && (
        <DlpDefectModal
          isOpen={isDlpDefectModalOpen}
          onClose={() => {
            setIsDlpDefectModalOpen(false);
            setDlpModalDefectId(null);
          }}
          project={project}
          currentUserObj={currentUserObj}
          onUpdateProject={onProjectUpdate}
          onUpdateProjectStatus={onUpdateProjectStatus}
          initialTab={dlpModalInitialTab}
          initialDefectId={dlpModalDefectId}
        />
      )}

      {/* Official Monthly KPI, Status Report & Supervision Consultant Performance Evaluation Reminder Pop-Up */}
      <MonthlyWindowReminderModal
        isOpen={isMonthlyReminderOpen}
        onClose={handleCloseMonthlyReminder}
        project={project}
        windowInfo={monthlyWindowInfo}
        onNavigate={onSwitchTab}
      />

      </div>
    </div>
  );
}
