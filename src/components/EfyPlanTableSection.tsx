import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, DownloadCloud, FileDown, Link2, Lock, Plus, RefreshCw, RotateCcw, ShieldCheck, Unlock } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { EfyAnnualLayerPlan, Project, User, canUnlockLocks } from '../types';
import {
  buildEfyPlansFromProgressPlan,
  buildProgressComparisonsActualMap,
  createEmpty12,
  normalize12,
  normalizeEfyYearPlan,
  resolveEfySlot
} from '../lib/efyPlanSync';
import { isStrictDirectorateAdmin, isStrictMasterAdmin } from '../lib/monthlyEvaluationLocks';
import { drawStandardPdfPageFrame, drawUniversalSignatureBlock, STRICT_1_INCH_MARGIN } from '../lib/pdfReportEngine';

const EFY_MONTH_SHORT = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];

type EfyPlanFieldKey =
  | 'physicalContractorPlan'
  | 'physicalEraPlan'
  | 'physicalActual'
  | 'subBasePlan'
  | 'subBaseActual'
  | 'baseCoursePlan'
  | 'baseCourseActual'
  | 'asphaltPlan'
  | 'asphaltActual';

interface EfyPlanBlockConfig {
  id: string;
  titleSuffix: string;
  rows: Array<{
    field: EfyPlanFieldKey;
    label: string;
  }>;
}

const EFY_PLAN_BLOCKS: EfyPlanBlockConfig[] = [
  {
    id: 'physical',
    titleSuffix: 'EFY Physical Plan',
    rows: [
      { field: 'physicalContractorPlan', label: 'Contractor Plan (Km)' },
      { field: 'physicalEraPlan', label: 'ERA Plan (Km)' },
      { field: 'physicalActual', label: 'Actual (Km)' }
    ]
  },
  {
    id: 'subbase',
    titleSuffix: 'EFY Sub Base PLAN',
    rows: [
      { field: 'subBasePlan', label: 'Plan (Km)' },
      { field: 'subBaseActual', label: 'Actual (Km)' }
    ]
  },
  {
    id: 'basecourse',
    titleSuffix: 'EFY Base Course PLAN',
    rows: [
      { field: 'baseCoursePlan', label: 'Plan (Km)' },
      { field: 'baseCourseActual', label: 'Actual (Km)' }
    ]
  },
  {
    id: 'asphalt',
    titleSuffix: 'EFY Asphalt PLAN',
    rows: [
      { field: 'asphaltPlan', label: 'Plan (Km)' },
      { field: 'asphaltActual', label: 'Actual (Km)' }
    ]
  }
];

function createEmptyEfyPlan(efyYear: string): EfyAnnualLayerPlan {
  return {
    efyYear,
    physicalContractorPlan: createEmpty12(),
    physicalEraPlan: createEmpty12(),
    physicalActual: createEmpty12(),
    subBasePlan: createEmpty12(),
    subBaseActual: createEmpty12(),
    baseCoursePlan: createEmpty12(),
    baseCourseActual: createEmpty12(),
    asphaltPlan: createEmpty12(),
    asphaltActual: createEmpty12()
  };
}

function normalizeEfyPlan(efyYear: string, raw?: Partial<EfyAnnualLayerPlan>): EfyAnnualLayerPlan {
  return normalizeEfyYearPlan(efyYear, raw);
}

export function getEfyMonthHeaders(efyYearStr: string): string[] {
  const efyNum = parseInt(efyYearStr, 10);
  if (isNaN(efyNum)) {
    return EFY_MONTH_SHORT;
  }
  const startGregorianYear = efyNum + 7; // e.g., 2017 EFY -> Jul-24..Dec-24, Jan-25..Jun-25
  const yyStart = String(startGregorianYear % 100).padStart(2, '0');
  const yyEnd = String((startGregorianYear + 1) % 100).padStart(2, '0');
  return EFY_MONTH_SHORT.map((m, idx) => `${m}-${idx < 6 ? yyStart : yyEnd}`);
}

function resolveInitialEfyYear(project: Project): string {
  const existingKeys = Object.keys(project.efyPlans || {}).filter(k => /^\d{4}$/.test(k));
  if (existingKeys.length > 0) {
    return existingKeys.sort((a, b) => Number(b) - Number(a))[0];
  }
  const labelMatch = (project.progressPlanLabels?.efyLabel || '').match(/(\d{4})/);
  if (labelMatch) {
    return labelMatch[1];
  }
  const now = new Date();
  const gYear = now.getFullYear();
  const gMonth = now.getMonth(); // 0-11 (Jul = 6)
  // Jul-Dec of 2024 falls in 2017 EFY (gYear - 7); Jan-Jun of 2025 falls in 2017 EFY (gYear - 8)
  const currentEfy = gMonth >= 6 ? gYear - 7 : gYear - 8;
  return String(currentEfy);
}

interface EfyCellInputProps {
  value: number | null;
  disabled?: boolean;
  ariaLabel: string;
  onCommit: (nextVal: number | null) => void;
}

const EfyCellInput: React.FC<EfyCellInputProps> = ({ value, disabled, ariaLabel, onCommit }) => {
  const formatVal = (v: number | null) => (v === null || v === undefined ? '' : String(v));
  const [text, setText] = useState<string>(() => formatVal(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(formatVal(value));
    }
  }, [value, focused]);

  const commit = () => {
    const trimmed = text.trim();
    if (trimmed === '') {
      onCommit(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setText(formatVal(value));
      return;
    }
    const rounded = Math.round(parsed * 1000) / 1000;
    onCommit(rounded);
  };

  return (
    <input
      type="number"
      step="0.01"
      min="0"
      disabled={disabled}
      value={text}
      aria-label={ariaLabel}
      onFocus={e => {
        setFocused(true);
        e.target.select();
      }}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setText(formatVal(value));
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className="w-full h-7 px-1 text-center text-[11px] font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 outline-none focus:bg-blue-50/70 dark:focus:bg-blue-950/40 disabled:opacity-60"
    />
  );
};

interface EfyPlanTableSectionProps {
  project: Project;
  isReadonly?: boolean;
  currentUser?: User | null;
  onSaveEfyPlans?: (efyPlans: Record<string, EfyAnnualLayerPlan>, actionDesc: string) => void;
}

export const EfyPlanTableSection: React.FC<EfyPlanTableSectionProps> = ({
  project,
  isReadonly = false,
  currentUser,
  onSaveEfyPlans
}) => {
  const isDirectorateAdmin = isStrictDirectorateAdmin(currentUser);
  const isMasterAdmin = isStrictMasterAdmin(currentUser);
  const canUnlockEfyPlan = canUnlockLocks(currentUser);
  const [selectedEfyYear, setSelectedEfyYear] = useState<string>(() => resolveInitialEfyYear(project));
  const [showAddYear, setShowAddYear] = useState<boolean>(false);
  const [customYearInput, setCustomYearInput] = useState<string>('');
  const [confirmClearYear, setConfirmClearYear] = useState<boolean>(false);
  const [pendingLockAction, setPendingLockAction] = useState<'lock' | 'unlock' | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [clearedActualCells, setClearedActualCells] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setSelectedEfyYear(resolveInitialEfyYear(project));
    setConfirmClearYear(false);
    setPendingLockAction(null);
    setNoticeMessage(null);
    setClearedActualCells(new Set());
  }, [project.id]);

  const activeProgressSlot = useMemo(
    () => resolveEfySlot(project.progressPlanLabels?.monthLabel, project.progressPlanLabels?.efyLabel),
    [project.progressPlanLabels?.monthLabel, project.progressPlanLabels?.efyLabel]
  );

  const progressActualMap = useMemo(
    () => buildProgressComparisonsActualMap(project),
    [project.progressPlanHistory, project.progressPlan, project.progressPlanLabels]
  );

  const availableYears = useMemo(() => {
    const defaults = ['2015', '2016', '2017', '2018', '2019', '2020', '2021'];
    const existing = Object.keys(project.efyPlans || {}).filter(k => /^\d{4}$/.test(k));
    const historyYears = Object.keys(progressActualMap).filter(k => /^\d{4}$/.test(k));
    const merged = Array.from(new Set([...defaults, ...existing, ...historyYears, selectedEfyYear, activeProgressSlot.efyYear]));
    return merged.sort((a, b) => Number(a) - Number(b));
  }, [project.efyPlans, progressActualMap, selectedEfyYear, activeProgressSlot.efyYear]);

  const activePlan = useMemo(
    () => normalizeEfyPlan(selectedEfyYear, project.efyPlans?.[selectedEfyYear]),
    [project.efyPlans, selectedEfyYear]
  );

  const isEfyYearLocked = Boolean(activePlan.isLocked);
  const isEffectiveReadonly = Boolean(isReadonly || isEfyYearLocked);

  const effectivePhysicalActual = useMemo(() => {
    const stored = normalize12(activePlan.physicalActual);
    const fallbackYear = progressActualMap[selectedEfyYear] || {};
    return stored.map((val, idx) => {
      if (typeof val === 'number') return val;
      if (clearedActualCells.has(`${selectedEfyYear}::${idx}`)) return null;
      const fb = fallbackYear[idx];
      return typeof fb === 'number' ? fb : null;
    });
  }, [activePlan.physicalActual, progressActualMap, selectedEfyYear, clearedActualCells]);

  const getRowValues = (field: EfyPlanFieldKey): Array<number | null> =>
    field === 'physicalActual' ? effectivePhysicalActual : normalize12(activePlan[field]);

  const monthHeaders = useMemo(
    () => getEfyMonthHeaders(selectedEfyYear),
    [selectedEfyYear]
  );

  const handlePullFromProgressComparisons = () => {
    if (isEffectiveReadonly || !onSaveEfyPlans) return;
    const activeMonthLabel = project.progressPlanLabels?.monthLabel || activeProgressSlot.gregorianMonthLabel;
    const activeEfyLabel = project.progressPlanLabels?.efyLabel || `EFY ${activeProgressSlot.efyYear}`;
    const contractorMonth = Number(project.progressPlan?.contractor?.month ?? 0);
    const eraMonth = Number(project.progressPlan?.era?.month ?? 0);
    const actualMonth = Number(project.progressPlan?.actual?.month ?? 0);
    if (project.efyPlans?.[activeProgressSlot.efyYear]?.isLocked) {
      setNoticeMessage(
        `Locked Plan: ${activeProgressSlot.efyYear} EFY Plan is approved and locked by Directorate Admin. Master Admin must unlock it before importing updates.`
      );
      return;
    }
    const { nextEfyPlans, slot } = buildEfyPlansFromProgressPlan(
      project.efyPlans,
      activeMonthLabel,
      activeEfyLabel,
      contractorMonth,
      eraMonth,
      actualMonth
    );

    // Backfill all recorded Progress Comparisons Actual months across unlocked EFY years
    Object.entries(progressActualMap).forEach(([yrKey, monthMap]) => {
      if (nextEfyPlans[yrKey]?.isLocked) return;
      const normalizedYr = normalizeEfyYearPlan(yrKey, nextEfyPlans[yrKey]);
      const actualArr = [...normalize12(normalizedYr.physicalActual)];
      let yrChanged = false;
      Object.entries(monthMap || {}).forEach(([idxStr, val]) => {
        const idx = Number(idxStr);
        if (idx >= 0 && idx < 12 && typeof val === 'number' && Number.isFinite(val)) {
          if (actualArr[idx] !== val) {
            actualArr[idx] = val;
            yrChanged = true;
          }
        }
      });
      if (yrChanged) {
        nextEfyPlans[yrKey] = {
          ...normalizedYr,
          physicalActual: actualArr,
          updatedAt: new Date().toISOString()
        };
      }
    });

    setClearedActualCells(new Set());
    setSelectedEfyYear(slot.efyYear);
    onSaveEfyPlans(
      nextEfyPlans,
      `Synced ${slot.efyYear} EFY Physical Plan (Contractor, ERA & Actual) from Progress Comparisons`
    );
  };

  const handleCellCommit = (field: EfyPlanFieldKey, monthIdx: number, nextVal: number | null) => {
    if (isEffectiveReadonly || !onSaveEfyPlans) return;

    if (field === 'physicalActual') {
      const cellKey = `${selectedEfyYear}::${monthIdx}`;
      setClearedActualCells(prev => {
        const next = new Set(prev);
        if (nextVal === null) {
          next.add(cellKey);
        } else {
          next.delete(cellKey);
        }
        return next;
      });
      const storedVal = normalize12(activePlan.physicalActual)[monthIdx];
      if (storedVal === nextVal && nextVal !== null) return;
      if (storedVal === null && nextVal === null && effectivePhysicalActual[monthIdx] === null) return;
    }

    const baseArr =
      field === 'physicalActual' ? effectivePhysicalActual : normalize12(activePlan[field]);
    if (field !== 'physicalActual' && baseArr[monthIdx] === nextVal) return;

    const updatedArr = [...baseArr];
    updatedArr[monthIdx] = nextVal;

    const updatedYearPlan: EfyAnnualLayerPlan = {
      ...activePlan,
      [field]: updatedArr,
      updatedAt: new Date().toISOString()
    };

    const nextPlans: Record<string, EfyAnnualLayerPlan> = {
      ...(project.efyPlans || {}),
      [selectedEfyYear]: updatedYearPlan
    };

    onSaveEfyPlans(
      nextPlans,
      `Updated ${selectedEfyYear} EFY Plan (${field}, ${monthHeaders[monthIdx]})`
    );
  };

  const handleClearYear = () => {
    if (isEffectiveReadonly || !onSaveEfyPlans) return;
    const nextPlans: Record<string, EfyAnnualLayerPlan> = {
      ...(project.efyPlans || {}),
      [selectedEfyYear]: {
        ...createEmptyEfyPlan(selectedEfyYear),
        updatedAt: new Date().toISOString()
      }
    };
    onSaveEfyPlans(nextPlans, `Cleared ${selectedEfyYear} EFY Plan entries`);
    setConfirmClearYear(false);
  };

  const requestToggleLockEfyPlan = () => {
    if (!onSaveEfyPlans) return;
    const currentlyLocked = Boolean(activePlan.isLocked);
    if (currentlyLocked) {
      if (!canUnlockEfyPlan) {
        setNoticeMessage(
          `Unauthorized: ${selectedEfyYear} EFY Plan is approved and locked by Directorate Admin. Only Master Admin or ICT User Admin is authorized to unlock it.`
        );
        return;
      }
      setPendingLockAction('unlock');
    } else {
      if (!isDirectorateAdmin) {
        setNoticeMessage('Unauthorized: Approving and locking EFY Plans is restricted exclusively to Directorate Admin.');
        return;
      }
      setPendingLockAction('lock');
    }
  };

  const confirmToggleLockEfyPlan = () => {
    if (!onSaveEfyPlans || !pendingLockAction) return;
    const currentlyLocked = pendingLockAction === 'unlock';
    if (currentlyLocked && !canUnlockEfyPlan) return;
    if (!currentlyLocked && !isDirectorateAdmin) return;

    const nowIso = new Date().toISOString();
    const actorName =
      currentUser?.fullName ||
      currentUser?.username ||
      (currentlyLocked ? 'Master Admin' : 'Directorate Admin');

    const updatedYearPlan: EfyAnnualLayerPlan = {
      ...activePlan,
      isLocked: !currentlyLocked,
      approvedByDirectorate: !currentlyLocked,
      approvedBy: !currentlyLocked ? actorName : undefined,
      approvedAt: !currentlyLocked ? nowIso : undefined,
      lockedBy: !currentlyLocked ? actorName : undefined,
      lockedAt: !currentlyLocked ? nowIso : undefined,
      unlockedBy: currentlyLocked ? actorName : undefined,
      unlockedAt: currentlyLocked ? nowIso : undefined,
      updatedAt: nowIso
    };

    const nextPlans: Record<string, EfyAnnualLayerPlan> = {
      ...(project.efyPlans || {}),
      [selectedEfyYear]: updatedYearPlan
    };

    setPendingLockAction(null);
    setNoticeMessage(null);
    onSaveEfyPlans(
      nextPlans,
      !currentlyLocked
        ? `Directorate Admin (${actorName}) approved & locked ${selectedEfyYear} EFY Plan & Pavement Progress Schedule`
        : `Master Admin (${actorName}) unlocked ${selectedEfyYear} EFY Plan & Pavement Progress Schedule`
    );
  };

  const handleAddYearSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customYearInput.trim().replace(/[^0-9]/g, '');
    if (cleaned.length !== 4) return;
    setSelectedEfyYear(cleaned);
    setCustomYearInput('');
    setShowAddYear(false);
    setConfirmClearYear(false);
  };

  const handleExportCsv = () => {
    const headerCols = ['Category / Row', ...monthHeaders, `${selectedEfyYear} EFY Sum (Km)`];
    const lines: string[] = [headerCols.join(',')];

    EFY_PLAN_BLOCKS.forEach(block => {
      lines.push(`"${selectedEfyYear} ${block.titleSuffix}",${monthHeaders.map(() => '').join(',')},`);
      block.rows.forEach(r => {
        const vals = getRowValues(r.field);
        const sum = vals.reduce<number>((acc, v) => acc + (typeof v === 'number' ? v : 0), 0);
        const cells = vals.map(v => (typeof v === 'number' ? String(v) : ''));
        lines.push(`"${r.label}",${cells.join(',')},${sum.toFixed(2)}`);
      });
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeProj = (project.name || 'Project').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
    a.download = `${safeProj}_${selectedEfyYear}_EFY_Plan.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF('l', 'pt', 'a4');
    const safeProj = (project.name || 'Project').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
    const projectTitle = project.name || 'Untitled Road Project';
    const docTitle = `${selectedEfyYear} EFY PLAN & PAVEMENT PROGRESS SCHEDULE (KM)`;
    const lockTag = isEfyYearLocked
      ? `Approved & Locked (${activePlan.lockedBy || activePlan.approvedBy || 'Directorate Admin'})`
      : 'Editable Schedule';
    const docSubtitle = `${projectTitle} • ${monthHeaders[0]} – ${monthHeaders[11]} • ${lockTag}`;

    const fitText = (text: string, maxW: number, fontSize: number, bold = false): string => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(10, maxW);
      let s = (text ?? '').toString();
      if (doc.getTextWidth(s) <= limit) return s;
      while (doc.getTextWidth(s + '..') > limit && s.length > 2) {
        s = s.slice(0, -1);
      }
      return s + '..';
    };

    const wrapText = (text: string, maxW: number, fontSize: number, bold = false): string[] => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      const limit = Math.max(10, maxW);
      const raw = (text ?? '').toString().trim();
      if (!raw) return ['-'];
      const words = raw.split(/\s+/);
      const safeWords: string[] = [];
      for (const word of words) {
        if (doc.getTextWidth(word) <= limit) {
          safeWords.push(word);
        } else {
          let chunk = '';
          for (let i = 0; i < word.length; i++) {
            const candidate = chunk + word[i];
            if (doc.getTextWidth(candidate) > limit && chunk.length > 0) {
              safeWords.push(chunk);
              chunk = word[i];
            } else {
              chunk = candidate;
            }
          }
          if (chunk) safeWords.push(chunk);
        }
      }
      const lines: string[] = doc.splitTextToSize(safeWords.join(' '), limit);
      return lines.length > 0 ? lines : ['-'];
    };

    let pageNo = 1;
    const drawFrame = (p: number, total: number) =>
      drawStandardPdfPageFrame(doc, p, total, {
        title: docTitle,
        subtitle: docSubtitle,
        projectCode: project.id ? project.id.slice(0, 10).toUpperCase() : undefined,
        footerText: `ETHIOPIAN ROADS ADMINISTRATION • ${selectedEfyYear} EFY PLAN & PAVEMENT PROGRESS SCHEDULE (KM)`
      });

    const frame = drawFrame(pageNo, 0);
    const { contentX, contentWidth, contentBottom } = frame;
    let curY = frame.contentY;

    // Project summary strip
    const metaBoxH = 28;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.roundedRect(contentX, curY, contentWidth, metaBoxH, 3, 3, 'FD');

    const metaCol1W = contentWidth * 0.40;
    const metaCol2W = contentWidth * 0.34;
    const metaCol3W = contentWidth - metaCol1W - metaCol2W;

    doc.setTextColor(15, 23, 42);
    doc.text(fitText(`PROJECT: ${projectTitle}`, metaCol1W - 14, 7, true), contentX + 7, curY + 11);
    doc.setTextColor(71, 85, 105);
    doc.text(
      fitText(`CONTRACTOR: ${project.contractor || 'N/A'}`, metaCol1W - 14, 6.2, false),
      contentX + 7,
      curY + 21
    );

    doc.setTextColor(15, 23, 42);
    doc.text(
      fitText(`DIRECTORATE: ${project.programDirectorate || 'N/A'} • PMO: ${project.pmo || 'N/A'}`, metaCol2W - 12, 6.5, true),
      contentX + metaCol1W + 6,
      curY + 11
    );
    doc.setTextColor(71, 85, 105);
    doc.text(
      fitText(`CONSULTANT: ${project.consultant || 'N/A'}`, metaCol2W - 12, 6.2, false),
      contentX + metaCol1W + 6,
      curY + 21
    );

    doc.setTextColor(30, 64, 175);
    doc.text(
      fitText(`FISCAL YEAR: ${selectedEfyYear} EFY`, metaCol3W - 12, 6.8, true),
      contentX + contentWidth - 7,
      curY + 11,
      { align: 'right' }
    );
    doc.setTextColor(isEfyYearLocked ? 190 : 21, isEfyYearLocked ? 18 : 128, isEfyYearLocked ? 60 : 61);
    doc.text(
      fitText(lockTag.toUpperCase(), metaCol3W - 12, 6, true),
      contentX + contentWidth - 7,
      curY + 21,
      { align: 'right' }
    );

    curY += metaBoxH + 7;

    // Table geometry across full printable width (~757.89 pt)
    const labelColW = 114;
    const sumColW = 67.89;
    const monthColW = (contentWidth - labelColW - sumColW) / 12;

    EFY_PLAN_BLOCKS.forEach((block, bIdx) => {
      const topHdrH = 16;
      const subHdrH = 14;
      const totalHdrH = topHdrH + subHdrH;
      const rowHeightEst = 16;
      const blockEstH = totalHdrH + block.rows.length * rowHeightEst;

      if (curY + blockEstH > contentBottom - 8) {
        doc.addPage();
        pageNo++;
        const nextFrame = drawFrame(pageNo, 0);
        curY = nextFrame.contentY;
      }

      const monthSpanX = contentX + labelColW;
      const monthSpanW = monthColW * 12;
      const sumColX = monthSpanX + monthSpanW;

      // Header Row 1: Category blank cell, Block Title spanning 12 months, EFY Sum cell
      doc.setFillColor(248, 250, 252);
      doc.rect(contentX, curY, labelColW, totalHdrH, 'F');

      doc.setFillColor(15, 23, 42);
      doc.rect(monthSpanX, curY, monthSpanW, topHdrH, 'F');

      doc.setFillColor(241, 245, 249);
      doc.rect(sumColX, curY, sumColW, totalHdrH, 'F');

      // Header Row 2: Month labels
      doc.setFillColor(248, 250, 252);
      doc.rect(monthSpanX, curY + topHdrH, monthSpanW, subHdrH, 'F');

      // Draw header text
      doc.setTextColor(255, 255, 255);
      doc.text(
        fitText(`${selectedEfyYear} ${block.titleSuffix}`, monthSpanW - 16, 7.5, true),
        monthSpanX + monthSpanW / 2,
        curY + 11,
        { align: 'center' }
      );

      doc.setTextColor(51, 65, 85);
      doc.text(
        fitText('METRIC (KM)', labelColW - 10, 6.2, true),
        contentX + 6,
        curY + totalHdrH / 2 + 2.5
      );

      const sumHdrLines = wrapText(`${selectedEfyYear} EFY Sum (Km)`, sumColW - 8, 6.2, true);
      const sumStartY = curY + (totalHdrH - sumHdrLines.length * 7.5) / 2 + 5.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(30, 41, 59);
      sumHdrLines.forEach((line, lIdx) => {
        doc.text(line, sumColX + sumColW / 2, sumStartY + lIdx * 7.5, { align: 'center' });
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(30, 41, 59);
      monthHeaders.forEach((mLabel, mIdx) => {
        const mX = monthSpanX + mIdx * monthColW;
        doc.text(fitText(mLabel, monthColW - 4, 6.2, true), mX + monthColW / 2, curY + topHdrH + 10, {
          align: 'center'
        });
      });

      // Header borders
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.5);
      doc.rect(contentX, curY, contentWidth, totalHdrH, 'S');
      doc.line(monthSpanX, curY, monthSpanX, curY + totalHdrH);
      doc.line(sumColX, curY, sumColX, curY + totalHdrH);
      doc.line(monthSpanX, curY + topHdrH, sumColX, curY + topHdrH);
      for (let mIdx = 1; mIdx < 12; mIdx++) {
        const divX = monthSpanX + mIdx * monthColW;
        doc.line(divX, curY + topHdrH, divX, curY + totalHdrH);
      }

      curY += totalHdrH;

      // Data Rows
      block.rows.forEach((row, rIdx) => {
        const rowValues = getRowValues(row.field).slice(0, 12);
        const isActualPhysicalRow = row.field === 'physicalActual';
        const hasValues = rowValues.some(v => typeof v === 'number');
        const rowEfySum = rowValues.reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : 0), 0);

        const rowLabelText = isActualPhysicalRow ? `${row.label} (Linked)` : row.label;
        const labelLines = wrapText(rowLabelText, labelColW - 10, 6.5, isActualPhysicalRow);
        const rH = Math.max(16, labelLines.length * 7.5 + 6);

        if (curY + rH > contentBottom - 8) {
          doc.addPage();
          pageNo++;
          const nextFrame = drawFrame(pageNo, 0);
          curY = nextFrame.contentY;
        }

        if (isActualPhysicalRow) {
          doc.setFillColor(238, 242, 255);
        } else if (rIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
        } else {
          doc.setFillColor(255, 255, 255);
        }
        doc.rect(contentX, curY, contentWidth, rH, 'F');

        // Sum column subtle tint
        doc.setFillColor(isActualPhysicalRow ? 224 : 241, isActualPhysicalRow ? 231 : 245, isActualPhysicalRow ? 255 : 249);
        doc.rect(sumColX, curY, sumColW, rH, 'F');

        // Cell borders
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.5);
        doc.rect(contentX, curY, contentWidth, rH, 'S');
        doc.line(monthSpanX, curY, monthSpanX, curY + rH);
        doc.line(sumColX, curY, sumColX, curY + rH);
        for (let mIdx = 1; mIdx < 12; mIdx++) {
          const divX = monthSpanX + mIdx * monthColW;
          doc.line(divX, curY, divX, curY + rH);
        }

        // Row label
        doc.setFont('helvetica', isActualPhysicalRow ? 'bold' : 'normal');
        doc.setFontSize(6.5);
        if (isActualPhysicalRow) {
          doc.setTextColor(55, 48, 163);
        } else {
          doc.setTextColor(15, 23, 42);
        }
        const labelStartY = curY + (rH - labelLines.length * 7.5) / 2 + 5.5;
        labelLines.forEach((line, lIdx) => {
          doc.text(line, contentX + 5, labelStartY + lIdx * 7.5);
        });

        // Monthly numbers
        rowValues.forEach((val, mIdx) => {
          const mX = monthSpanX + mIdx * monthColW;
          const isLinkedCell =
            block.id === 'physical' &&
            selectedEfyYear === activeProgressSlot.efyYear &&
            mIdx === activeProgressSlot.monthIndex;

          if (isLinkedCell) {
            doc.setDrawColor(59, 130, 246);
            doc.setLineWidth(0.9);
            doc.rect(mX + 0.7, curY + 0.7, monthColW - 1.4, rH - 1.4, 'S');
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(0.5);
          }

          const valStr = typeof val === 'number' ? val.toFixed(2) : '-';
          doc.setTextColor(typeof val === 'number' ? 15 : 148, typeof val === 'number' ? 23 : 163, typeof val === 'number' ? 42 : 184);
          doc.text(
            fitText(valStr, monthColW - 6, 6.5, typeof val === 'number' && isActualPhysicalRow),
            mX + monthColW / 2,
            curY + rH / 2 + 2.3,
            { align: 'center' }
          );
        });

        // Row EFY Sum
        const sumStr = hasValues ? rowEfySum.toFixed(2) : '-';
        doc.setTextColor(hasValues ? 15 : 148, hasValues ? 23 : 163, hasValues ? 42 : 184);
        doc.text(
          fitText(sumStr, sumColW - 8, 6.8, true),
          sumColX + sumColW - 5,
          curY + rH / 2 + 2.3,
          { align: 'right' }
        );

        curY += rH;
      });

      if (bIdx < EFY_PLAN_BLOCKS.length - 1) {
        curY += 7;
      }
    });

    curY += 2;
    if (curY + 75 > contentBottom) {
      doc.addPage();
      pageNo++;
      const nextFrame = drawFrame(pageNo, 0);
      curY = nextFrame.contentY;
    }

    drawUniversalSignatureBlock(doc, currentUser, {
      y: curY,
      margin: STRICT_1_INCH_MARGIN + 6,
      contentWidth,
      orientation: 'l'
    });

    // Stamp accurate Page X of Y on every page without redrawing headers
    const totalPages = pageNo;
    const footerY = doc.internal.pageSize.getHeight() - STRICT_1_INCH_MARGIN - 22;
    const pageWidth = doc.internal.pageSize.getWidth();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFillColor(255, 255, 255);
      doc.rect(pageWidth - STRICT_1_INCH_MARGIN - 110, footerY + 2, 106, 16, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(`Page ${p} of ${totalPages}`, pageWidth - STRICT_1_INCH_MARGIN - 6, footerY + 12, { align: 'right' });
    }

    doc.save(`${safeProj}_${selectedEfyYear}_EFY_Plan_Schedule.pdf`);
  };

  const hasAnyValueInYear = useMemo(() => {
    return EFY_PLAN_BLOCKS.some(b =>
      b.rows.some(r => getRowValues(r.field).some(v => typeof v === 'number'))
    );
  }, [activePlan, effectivePhysicalActual]);

  return (
    <section
      aria-label="EFY Annual Plan Table"
      className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Card Header */}
      <div className="p-3.5 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700/50 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarRange className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wide">
              {selectedEfyYear} EFY Plan &amp; Pavement Progress Schedule (Km)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                Record monthly Contractor/ERA Physical Plan &amp; Actual and Sub Base, Base Course, and Asphalt Plan vs. Actual in Km ({monthHeaders[0]} – {monthHeaders[11]}).
              </span>
              <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                <Link2 className="w-3 h-3 shrink-0" />
                <span>
                  Auto-linked to Progress Comparisons ({project.progressPlanLabels?.monthLabel || activeProgressSlot.gregorianMonthLabel} · {activeProgressSlot.efyYear} EFY)
                </span>
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>EFY Year:</span>
            <select
              value={selectedEfyYear}
              onChange={e => {
                setSelectedEfyYear(e.target.value);
                setConfirmClearYear(false);
              }}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500 cursor-pointer"
              aria-label="Select Ethiopian Fiscal Year"
            >
              {availableYears.map(yr => (
                <option key={yr} value={yr}>
                  {yr} EFY
                </option>
              ))}
            </select>
          </label>

          {showAddYear ? (
            <form onSubmit={handleAddYearSubmit} className="flex items-center gap-1">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={customYearInput}
                onChange={e => setCustomYearInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="e.g. 2023"
                className="w-20 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white outline-none focus:border-blue-500"
                aria-label="Enter 4-digit EFY year"
              />
              <button
                type="submit"
                className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Go
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddYear(false);
                  setCustomYearInput('');
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddYear(true)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>EFY Year</span>
            </button>
          )}

          {!isEffectiveReadonly && onSaveEfyPlans && (
            <button
              type="button"
              onClick={handlePullFromProgressComparisons}
              className="px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
              title={`Import Contractor (${(project.progressPlan?.contractor?.month ?? 0).toFixed(2)} Km), ERA (${(project.progressPlan?.era?.month ?? 0).toFixed(2)} Km) & Actual (${(project.progressPlan?.actual?.month ?? 0).toFixed(2)} Km) for ${project.progressPlanLabels?.monthLabel || activeProgressSlot.gregorianMonthLabel} into ${activeProgressSlot.efyYear} EFY Plan`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Pull Active Month ({activeProgressSlot.gregorianMonthLabel})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            title={`Export ${selectedEfyYear} EFY Plan as CSV`}
          >
            <DownloadCloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            title={`Export ${selectedEfyYear} EFY Plan & Pavement Progress Schedule as PDF`}
          >
            <FileDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Export PDF</span>
          </button>

          {!isEffectiveReadonly && hasAnyValueInYear && (
            confirmClearYear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClearYear}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearYear(false)}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearYear(true)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-600 dark:text-slate-300 hover:text-rose-600 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                title={`Clear all entries for ${selectedEfyYear} EFY`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear {selectedEfyYear}</span>
              </button>
            )
          )}

          {onSaveEfyPlans && !isEfyYearLocked && isDirectorateAdmin && (
            pendingLockAction === 'lock' ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={confirmToggleLockEfyPlan}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Confirm Lock {selectedEfyYear}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingLockAction(null)}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={requestToggleLockEfyPlan}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                title={`Directorate Admin Only: Approve & Lock ${selectedEfyYear} EFY Plan against further edits`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Approve &amp; Lock {selectedEfyYear} Plan</span>
              </button>
            )
          )}

          {onSaveEfyPlans && isEfyYearLocked && canUnlockEfyPlan && (
            pendingLockAction === 'unlock' ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={confirmToggleLockEfyPlan}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Confirm Unlock {selectedEfyYear}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingLockAction(null)}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={requestToggleLockEfyPlan}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                title={`Master Admin Only: Unlock ${selectedEfyYear} EFY Plan for edits`}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock {selectedEfyYear} Plan</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Inline Notice Banner (replaces browser alert dialogs) */}
      {noticeMessage && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span>{noticeMessage}</span>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="text-amber-700 dark:text-amber-300 hover:underline font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Directorate Admin Approval & Lock Banner */}
      {isEfyYearLocked && (
        <div className="px-4 py-2.5 bg-rose-50/90 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-800/60 flex flex-wrap items-center justify-between gap-2 text-rose-950 dark:text-rose-200">
          <div className="flex items-center gap-2 text-xs">
            <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              <strong className="font-bold uppercase tracking-wide">{selectedEfyYear} EFY Plan Approved &amp; Locked</strong>
              {' '}by <strong>{activePlan.lockedBy || activePlan.approvedBy || 'Directorate Admin'}</strong>
              {activePlan.approvedAt ? ` on ${new Date(activePlan.approvedAt).toLocaleDateString()}` : ''}.
              {' '}All plan cells are read-only until unlocked by Master Admin.
            </span>
          </div>
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white shrink-0">
            Directorate Admin Locked
          </span>
        </div>
      )}

      {/* 4 Stacked EFY Plan Tables matching reference format */}
      <div className="p-3.5 space-y-4">
        {EFY_PLAN_BLOCKS.map(block => (
          <div key={block.id} className="w-full">
            <table className="w-full border-collapse text-xs text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70">
                  <th
                    rowSpan={2}
                    className="border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    aria-label={`${selectedEfyYear} ${block.titleSuffix} row labels`}
                  />
                  <th
                    colSpan={12}
                    className="py-1.5 px-2 text-center font-bold text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700"
                  >
                    {selectedEfyYear} {block.titleSuffix}
                  </th>
                  <th
                    rowSpan={2}
                    title={`Sum of the 12 months (${monthHeaders[0]} – ${monthHeaders[11]}) for ${selectedEfyYear} EFY only`}
                    className="py-1 px-2 text-center font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70"
                  >
                    {selectedEfyYear} EFY Sum (Km)
                  </th>
                </tr>
                <tr className="bg-white dark:bg-slate-800/90">
                  {monthHeaders.map(mLabel => (
                    <th
                      key={`${block.id}-${mLabel}`}
                      className="py-1 px-1 text-center font-medium text-[11px] text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 tabular-nums"
                    >
                      {mLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map(row => {
                  const rowValues = getRowValues(row.field).slice(0, 12);
                  const isActualPhysicalRow = row.field === 'physicalActual';
                  const hasValues = rowValues.some(v => typeof v === 'number');
                  const rowEfySum = rowValues.reduce<number>(
                    (sum, v) => sum + (typeof v === 'number' ? v : 0),
                    0
                  );
                  return (
                    <tr
                      key={`${block.id}-${row.field}`}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-900/30 transition-colors ${
                        isActualPhysicalRow ? 'bg-indigo-50/35 dark:bg-indigo-950/15' : ''
                      }`}
                    >
                      <th
                        scope="row"
                        className={`py-1 px-2 text-left font-medium text-[11px] border border-slate-300 dark:border-slate-700 ${
                          isActualPhysicalRow
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-200 font-semibold'
                            : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.label}</span>
                          {isActualPhysicalRow && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 text-[9px] font-bold uppercase tracking-tight rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-700/60"
                              title="Bidirectionally linked with Progress Comparisons Actual"
                            >
                              <Link2 className="w-2.5 h-2.5 shrink-0" />
                              <span>Linked</span>
                            </span>
                          )}
                        </span>
                      </th>
                      {monthHeaders.map((mLabel, mIdx) => {
                        const isLinkedCell =
                          block.id === 'physical' &&
                          selectedEfyYear === activeProgressSlot.efyYear &&
                          mIdx === activeProgressSlot.monthIndex;
                        const hasProgressActualValue =
                          isActualPhysicalRow &&
                          typeof progressActualMap[selectedEfyYear]?.[mIdx] === 'number';
                        return (
                          <td
                            key={`${block.id}-${row.field}-${mIdx}`}
                            className={`p-0 border border-slate-300 dark:border-slate-700 ${
                              isLinkedCell
                                ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-inset ring-blue-400/70 dark:ring-blue-600/70'
                                : hasProgressActualValue
                                ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                                : ''
                            }`}
                            title={
                              isLinkedCell
                                ? `Linked with Progress Comparisons Monthly Status Report (${project.progressPlanLabels?.monthLabel || mLabel})`
                                : hasProgressActualValue
                                ? `Linked with Progress Comparisons Actual (${mLabel}: ${progressActualMap[selectedEfyYear][mIdx].toFixed(2)} Km)`
                                : undefined
                            }
                          >
                            <EfyCellInput
                              value={rowValues[mIdx] ?? null}
                              disabled={isEffectiveReadonly}
                              ariaLabel={`${selectedEfyYear} ${block.titleSuffix} - ${row.label} - ${mLabel}`}
                              onCommit={val => handleCellCommit(row.field, mIdx, val)}
                            />
                          </td>
                        );
                      })}
                      <td
                        className="py-1 px-2 text-right font-mono font-semibold text-[11px] tabular-nums text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40"
                        title={
                          hasValues
                            ? `Sum for ${selectedEfyYear} EFY (${monthHeaders[0]} – ${monthHeaders[11]}): ${rowEfySum.toFixed(2)} Km`
                            : `No values recorded for ${selectedEfyYear} EFY`
                        }
                      >
                        {hasValues ? rowEfySum.toFixed(2) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  );
};
