import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Search,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Project, User, isProjectClosed } from '../types';
import { drawEraLogo } from '../lib/pdfReportEngine';
import {
  createPeriodForYearMonth,
  getMonthlyReminderWindow,
  getMonthlyTasksChecklist,
  getRecentMonthOptions,
  MonthlyTasksChecklist,
} from '../lib/monthlyReminderWindow';

export type MissingEvalFilter =
  | 'incomplete'
  | 'missing_kpi'
  | 'missing_status'
  | 'missing_consultant'
  | 'completed'
  | 'all';

interface EvaluatedProjectRow {
  project: Project;
  checklist: MonthlyTasksChecklist;
  missingLabels: string[];
  consultantName: string;
}

interface IncompleteMonthlyEvaluationsViewProps {
  projects: Project[];
  currentUserObj: User;
  groupType: 'directorate' | 'pmo' | 'contractor' | 'consultant';
  selectedGroup: string;
  onSelectProject?: (projectId: string, autoOpenApprovals?: boolean, initialTab?: string) => void;
  drawUniversalSignatureBlock?: (doc: any, startY: number, orientation?: 'p' | 'l') => number;
}

const getConsultantDisplay = (p: Project): string => {
  if (p.supervisionConsultant?.firmName?.trim()) return p.supervisionConsultant.firmName.trim();
  if (p.consultant?.trim()) return p.consultant.trim();
  return 'Not Specified';
};

export default function IncompleteMonthlyEvaluationsView({
  projects,
  currentUserObj,
  groupType,
  selectedGroup,
  onSelectProject,
  drawUniversalSignatureBlock,
}: IncompleteMonthlyEvaluationsViewProps) {
  const defaultWindow = useMemo(() => getMonthlyReminderWindow(), []);
  const monthOptions = useMemo(() => getRecentMonthOptions(18), []);

  const [selectedMonthYYYYMM, setSelectedMonthYYYYMM] = useState<string>(defaultWindow.monthYYYYMM);
  const [filterMode, setFilterMode] = useState<MissingEvalFilter>('incomplete');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [includeClosedProjects, setIncludeClosedProjects] = useState<boolean>(false);

  const periodInfo = useMemo(
    () => createPeriodForYearMonth(selectedMonthYYYYMM),
    [selectedMonthYYYYMM]
  );

  // Filter out closed/completed contracts unless user opts to include them
  const eligibleProjects = useMemo(() => {
    return projects.filter((p) => {
      if (!includeClosedProjects && isProjectClosed(p.status)) return false;
      return true;
    });
  }, [projects, includeClosedProjects]);

  const evaluatedRows = useMemo<EvaluatedProjectRow[]>(() => {
    return eligibleProjects.map((project) => {
      const checklist = getMonthlyTasksChecklist(project, periodInfo);
      const missingLabels: string[] = [];
      if (!checklist.kpi.isCompleted) missingLabels.push('Monthly KPI Evaluation');
      if (!checklist.statusReport.isCompleted) missingLabels.push('Monthly Status Report');
      if (!checklist.consultantEvaluation.isCompleted) {
        missingLabels.push('Monthly Supervision Consultant Performance Evaluation');
      }
      return {
        project,
        checklist,
        missingLabels,
        consultantName: getConsultantDisplay(project),
      };
    });
  }, [eligibleProjects, periodInfo]);

  const summaryStats = useMemo(() => {
    const total = evaluatedRows.length;
    const incompleteCount = evaluatedRows.filter((r) => r.checklist.missingCount > 0).length;
    const completedCount = total - incompleteCount;
    const missingKpiCount = evaluatedRows.filter((r) => !r.checklist.kpi.isCompleted).length;
    const missingStatusCount = evaluatedRows.filter((r) => !r.checklist.statusReport.isCompleted).length;
    const missingConsultantCount = evaluatedRows.filter(
      (r) => !r.checklist.consultantEvaluation.isCompleted
    ).length;
    const compliancePct = total > 0 ? Math.round((completedCount / total) * 100) : 100;

    return {
      total,
      incompleteCount,
      completedCount,
      missingKpiCount,
      missingStatusCount,
      missingConsultantCount,
      compliancePct,
    };
  }, [evaluatedRows]);

  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedRows
      .filter((row) => {
        if (filterMode === 'incomplete' && row.checklist.missingCount === 0) return false;
        if (filterMode === 'missing_kpi' && row.checklist.kpi.isCompleted) return false;
        if (filterMode === 'missing_status' && row.checklist.statusReport.isCompleted) return false;
        if (filterMode === 'missing_consultant' && row.checklist.consultantEvaluation.isCompleted) {
          return false;
        }
        if (filterMode === 'completed' && row.checklist.missingCount > 0) return false;

        if (!q) return true;
        return (
          row.project.name.toLowerCase().includes(q) ||
          row.project.id.toLowerCase().includes(q) ||
          (row.project.programDirectorate || '').toLowerCase().includes(q) ||
          (row.project.pmo || '').toLowerCase().includes(q) ||
          (row.project.contractor || '').toLowerCase().includes(q) ||
          row.consultantName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Prioritize highest missing count first, then alphabetical project name
        if (b.checklist.missingCount !== a.checklist.missingCount) {
          return b.checklist.missingCount - a.checklist.missingCount;
        }
        return a.project.name.localeCompare(b.project.name);
      });
  }, [evaluatedRows, filterMode, searchQuery]);

  const filterTitleLabel = useMemo(() => {
    switch (filterMode) {
      case 'incomplete':
        return 'Projects With Incomplete Monthly Evaluations';
      case 'missing_kpi':
        return 'Projects Missing Monthly KPI Evaluation';
      case 'missing_status':
        return 'Projects Missing Monthly Status Report';
      case 'missing_consultant':
        return 'Projects Missing Monthly Consultant Performance Evaluation';
      case 'completed':
        return 'Projects With All Monthly Evaluations Completed';
      default:
        return 'All Evaluated Projects Monthly Compliance Status';
    }
  }, [filterMode]);

  const handleExportCSV = () => {
    const headers = [
      'No.',
      'Target Month',
      'Project ID',
      'Project Name',
      'Program Directorate',
      'PMO Group',
      'Project Status',
      'Contractor',
      'Supervision Consultant',
      'Monthly KPI Evaluation Status',
      'Monthly Status Report Status',
      'Monthly Supervision Consultant Evaluation Status',
      'Missing Evaluations Count',
      'Pending Evaluation Items',
    ];

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const lines = [
      headers.map(escapeCsv).join(','),
      ...displayedRows.map((row, idx) =>
        [
          idx + 1,
          `${periodInfo.monthFullName} (${periodInfo.monthKey})`,
          row.project.id,
          row.project.name,
          row.project.programDirectorate || 'Southern',
          row.project.pmo || 'PMO 1',
          row.project.status || 'Active',
          row.project.contractor || 'N/A',
          row.consultantName,
          row.checklist.kpi.isCompleted ? `Completed - ${row.checklist.kpi.statusLabel}` : `INCOMPLETE - ${row.checklist.kpi.statusLabel}`,
          row.checklist.statusReport.isCompleted
            ? `Completed - ${row.checklist.statusReport.statusLabel}`
            : `INCOMPLETE - ${row.checklist.statusReport.statusLabel}`,
          row.checklist.consultantEvaluation.isCompleted
            ? `Completed - ${row.checklist.consultantEvaluation.statusLabel}`
            : `INCOMPLETE - ${row.checklist.consultantEvaluation.statusLabel}`,
          `${row.checklist.missingCount} / 3`,
          row.missingLabels.length > 0 ? row.missingLabels.join('; ') : 'None (All Completed)',
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeGroup = selectedGroup.replace(/\s+/g, '_');
    link.setAttribute(
      'download',
      `ERA_Incomplete_Monthly_Evaluations_${periodInfo.monthYYYYMM}_${groupType}_${safeGroup}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF('l', 'pt', 'a4'); // Landscape A4 (841.89 x 595.28)
    const originalSetFont = doc.setFont;
    (doc as any).setFont = function (this: any, fontName: string, fontStyle?: string, ...args: any[]) {
      const targetFont = fontName === 'helvetica' ? 'times' : fontName;
      return originalSetFont.call(this, targetFont, fontStyle, ...args);
    };

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let pageCount = 1;

    const drawHeaderFooter = () => {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      // Amber/Rose compliance accent bar
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3,
      });

      const dsW = 140;
      const dsX = pageWidth - 40 - dsW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX, 28, dsW, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text('EVALUATION TARGET MONTH', dsX + 6, 35);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(180, 83, 9);
      doc.text(`${periodInfo.monthFullName.toUpperCase()} (${periodInfo.monthKey})`, dsX + 6, 44);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `GENERATED: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`,
        dsX + 6,
        51
      );

      const maxTitleW = dsX - 72 - 12;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(
        'ETHIOPIAN ROADS ADMINISTRATION (ERA) • MONTHLY EVALUATION COMPLIANCE REPORT',
        72,
        39
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const subtitle = `${filterTitleLabel.toUpperCase()} • SCOPE: ${groupType.toUpperCase()} (${selectedGroup.toUpperCase()}) • PREPARED BY: ${(currentUserObj?.username || 'SYSTEM').toUpperCase()}`;
      const wrappedSub = doc.splitTextToSize(subtitle, maxTitleW);
      doc.text(wrappedSub[0] || subtitle, 72, 50);

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.75);
      doc.line(40, 58, pageWidth - 40, 58);
      doc.line(40, pageHeight - 40, pageWidth - 40, pageHeight - 40);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `ERA PROJECT GOVERNANCE & PERFORMANCE MONITORING • WINDOW: ${periodInfo.windowStartFormatted} – ${periodInfo.windowEndFormatted}`,
        40,
        pageHeight - 25
      );
      doc.setFont('helvetica', 'bold');
      doc.text(`Page ${pageCount}`, pageWidth - 65, pageHeight - 25);
    };

    drawHeaderFooter();

    // Top Summary KPI Boxes on Page 1
    const cardY = 66;
    const cardH = 44;
    const gap = 8;
    const totalW = pageWidth - 80;
    const cardW = (totalW - gap * 3) / 4;

    const cards = [
      {
        title: 'INCOMPLETE PROJECTS',
        value: `${summaryStats.incompleteCount} / ${summaryStats.total}`,
        sub: `${summaryStats.compliancePct}% full compliance rate`,
        accent: [185, 28, 28] as [number, number, number],
      },
      {
        title: 'MISSING MONTHLY KPI EVAL',
        value: `${summaryStats.missingKpiCount} Projects`,
        sub: 'KPI not approved & locked by Directorate',
        accent: [217, 119, 6] as [number, number, number],
      },
      {
        title: 'MISSING MONTHLY STATUS REPORT',
        value: `${summaryStats.missingStatusCount} Projects`,
        sub: 'Status report not approved & locked',
        accent: [37, 99, 235] as [number, number, number],
      },
      {
        title: 'MISSING CONSULTANT EVAL',
        value: `${summaryStats.missingConsultantCount} Projects`,
        sub: 'Consultant eval not approved & locked',
        accent: [124, 58, 237] as [number, number, number],
      },
    ];

    cards.forEach((c, idx) => {
      const cx = 40 + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(cx, cardY, cardW, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.title, cx + 8, cardY + 13);

      doc.setFontSize(11);
      doc.setTextColor(c.accent[0], c.accent[1], c.accent[2]);
      doc.text(c.value, cx + 8, cardY + 27);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.sub, cx + 8, cardY + 38);
    });

    // Table Columns
    const col = {
      idx: 40,
      project: 64,
      group: 280,
      consultant: 375,
      kpi: 495,
      status: 600,
      consultEval: 700,
      missing: 775,
    };

    const drawTableHeader = (y: number) => {
      doc.setFillColor(15, 23, 42);
      doc.rect(40, y, pageWidth - 80, 22, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(255, 255, 255);
      doc.text('#', col.idx + 6, y + 14);
      doc.text('PROJECT NAME & ID', col.project + 4, y + 14);
      doc.text('DIRECTORATE / PMO', col.group + 4, y + 14);
      doc.text('CONSULTANT', col.consultant + 4, y + 14);
      doc.text('MONTHLY KPI EVAL', col.kpi + 4, y + 14);
      doc.text('MONTHLY STATUS RPT', col.status + 4, y + 14);
      doc.text('CONSULTANT EVAL', col.consultEval + 4, y + 14);
      doc.text('PENDING', col.missing + 4, y + 14);
    };

    let curY = 120;
    drawTableHeader(curY);
    curY += 22;

    if (displayedRows.length === 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(16, 185, 129);
      doc.text(
        `All active projects in this scope have completed their monthly evaluations for ${periodInfo.monthFullName}.`,
        46,
        curY + 26
      );
      curY += 44;
    } else {
      displayedRows.forEach((row, idx) => {
        const titleLines = doc.splitTextToSize(row.project.name, col.group - col.project - 10);
        const consultLines = doc.splitTextToSize(row.consultantName, col.kpi - col.consultant - 10);
        const kpiText = row.checklist.kpi.isCompleted
          ? 'Approved & Locked'
          : row.checklist.kpi.hasDraft
          ? 'Draft (Pending Lock)'
          : 'Not Started';
        const statusText = row.checklist.statusReport.isCompleted
          ? 'Approved & Locked'
          : row.checklist.statusReport.hasDraft
          ? 'Draft (Pending Lock)'
          : 'Pending Update';
        const consultEvalText = row.checklist.consultantEvaluation.isCompleted
          ? `Locked (${row.checklist.consultantEvaluation.score?.toFixed(0) ?? ''}%)`
          : row.checklist.consultantEvaluation.hasDraft
          ? `Draft (${row.checklist.consultantEvaluation.score?.toFixed(0) ?? ''}%)`
          : 'Pending Eval';

        const maxLines = Math.max(Math.min(titleLines.length, 2), Math.min(consultLines.length, 2), 1);
        const rowH = Math.max(24, maxLines * 10 + 10);

        if (curY + rowH > pageHeight - 52) {
          doc.addPage();
          pageCount += 1;
          drawHeaderFooter();
          curY = 68;
          drawTableHeader(curY);
          curY += 22;
        }

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(40, curY, pageWidth - 80, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.5);
        doc.line(40, curY + rowH, pageWidth - 40, curY + rowH);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(String(idx + 1), col.idx + 6, curY + 13);

        doc.setTextColor(15, 23, 42);
        doc.text(titleLines.slice(0, 2), col.project + 4, curY + 12);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        doc.text(
          `${row.project.programDirectorate || 'Southern'} / ${row.project.pmo || 'PMO 1'}`,
          col.group + 4,
          curY + 13
        );
        doc.text(consultLines.slice(0, 2), col.consultant + 4, curY + 12);

        // KPI status
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(
          row.checklist.kpi.isCompleted ? 22 : row.checklist.kpi.hasDraft ? 180 : 185,
          row.checklist.kpi.isCompleted ? 163 : row.checklist.kpi.hasDraft ? 83 : 28,
          row.checklist.kpi.isCompleted ? 74 : row.checklist.kpi.hasDraft ? 9 : 28
        );
        doc.text(kpiText, col.kpi + 4, curY + 13);

        // Status report
        doc.setTextColor(
          row.checklist.statusReport.isCompleted ? 22 : row.checklist.statusReport.hasDraft ? 180 : 185,
          row.checklist.statusReport.isCompleted ? 163 : row.checklist.statusReport.hasDraft ? 83 : 28,
          row.checklist.statusReport.isCompleted ? 74 : row.checklist.statusReport.hasDraft ? 9 : 28
        );
        doc.text(statusText, col.status + 4, curY + 13);

        // Consultant eval
        doc.setTextColor(
          row.checklist.consultantEvaluation.isCompleted
            ? 22
            : row.checklist.consultantEvaluation.hasDraft
            ? 180
            : 185,
          row.checklist.consultantEvaluation.isCompleted
            ? 163
            : row.checklist.consultantEvaluation.hasDraft
            ? 83
            : 28,
          row.checklist.consultantEvaluation.isCompleted
            ? 74
            : row.checklist.consultantEvaluation.hasDraft
            ? 9
            : 28
        );
        doc.text(consultEvalText, col.consultEval + 4, curY + 13);

        // Missing badge
        doc.setTextColor(row.checklist.missingCount > 0 ? 185 : 22, row.checklist.missingCount > 0 ? 28 : 163, row.checklist.missingCount > 0 ? 28 : 74);
        doc.text(
          row.checklist.missingCount > 0 ? `${row.checklist.missingCount} / 3` : '0 / 3',
          col.missing + 4,
          curY + 13
        );

        curY += rowH;
      });
    }

    if (drawUniversalSignatureBlock) {
      drawUniversalSignatureBlock(doc, curY + 12, 'l');
    }

    const safeGroup = selectedGroup.replace(/\s+/g, '_');
    doc.save(`ERA_Incomplete_Monthly_Evaluations_${periodInfo.monthYYYYMM}_${groupType}_${safeGroup}.pdf`);
  };

  return (
    <div className="space-y-3">
      {/* Month Selection & Compliance Period Banner */}
      <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ClipboardCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-zinc-100">
                Monthly Evaluation Non-Compliance Audit
              </h4>
              <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[10px] font-black">
                {periodInfo.monthFullName} ({periodInfo.monthKey})
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              Audits <strong>Monthly KPI Evaluation</strong>, <strong>Monthly Status Report</strong>, and{' '}
              <strong>Monthly Supervision Consultant Performance Evaluation</strong> for the selected month (
              {periodInfo.windowStartFormatted} – {periodInfo.windowEndFormatted}).
            </p>
          </div>
        </div>

        {/* Specific Month Selector + Export Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 rounded-lg px-2 py-1 shadow-2xs">
            <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <label htmlFor="select-eval-audit-month" className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">
              Month:
            </label>
            <select
              id="select-eval-audit-month"
              value={
                monthOptions.some((o) => o.value === selectedMonthYYYYMM)
                  ? selectedMonthYYYYMM
                  : '__custom__'
              }
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setSelectedMonthYYYYMM(e.target.value);
                }
              }}
              className="text-xs font-bold bg-transparent text-slate-800 dark:text-zinc-100 outline-none cursor-pointer"
            >
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value} className="dark:bg-slate-900">
                  {opt.label}
                </option>
              ))}
              {!monthOptions.some((o) => o.value === selectedMonthYYYYMM) && (
                <option value="__custom__" className="dark:bg-slate-900">
                  {periodInfo.monthFullName} ({periodInfo.monthKey})
                </option>
              )}
            </select>
            <input
              type="month"
              aria-label="Pick exact month"
              value={selectedMonthYYYYMM}
              onChange={(e) => {
                if (e.target.value) setSelectedMonthYYYYMM(e.target.value);
              }}
              className="text-[11px] font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 text-slate-700 dark:text-zinc-200 outline-none cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={handleExportPDF}
            id="btn-export-incomplete-eval-pdf"
            disabled={eligibleProjects.length === 0}
            className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-2xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export PDF List
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            id="btn-export-incomplete-eval-csv"
            disabled={eligibleProjects.length === 0}
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-750 disabled:opacity-50 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg text-xs font-extrabold border border-slate-200 dark:border-slate-700 transition cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export CSV
          </button>
        </div>
      </div>

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div
          className={`p-2.5 rounded-xl border space-y-0.5 ${
            summaryStats.incompleteCount > 0
              ? 'bg-rose-50/50 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/50'
              : 'bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-900/50'
          }`}
        >
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            INCOMPLETE PROJECTS
          </span>
          <div className="flex items-baseline gap-1.5">
            <span
              className={`text-lg font-black ${
                summaryStats.incompleteCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {summaryStats.incompleteCount}
            </span>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              / {summaryStats.total} projects
            </span>
          </div>
          <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
            {summaryStats.completedCount} fully completed ({summaryStats.compliancePct}%)
          </div>
        </div>

        <div className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/30 space-y-0.5">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            MISSING MONTHLY KPI EVAL
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-black text-amber-600 dark:text-amber-400">
              {summaryStats.missingKpiCount}
            </span>
            <span className="text-[11px] font-bold text-slate-400">pending</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <BarChart3 className="w-3 h-3 text-amber-500" /> KPI not approved & locked
          </div>
        </div>

        <div className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/30 space-y-0.5">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            MISSING STATUS REPORT
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-black text-blue-600 dark:text-blue-400">
              {summaryStats.missingStatusCount}
            </span>
            <span className="text-[11px] font-bold text-slate-400">pending</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-blue-500" /> Status report not locked
          </div>
        </div>

        <div className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-900/30 space-y-0.5">
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            MISSING CONSULTANT EVAL
          </span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-black text-purple-600 dark:text-purple-400">
              {summaryStats.missingConsultantCount}
            </span>
            <span className="text-[11px] font-bold text-slate-400">pending</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <UserCheck className="w-3 h-3 text-purple-500" /> Consultant eval not locked
          </div>
        </div>
      </div>

      {/* Category Filter Pills, Closed Toggle & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-900/40 p-2 rounded-xl border border-slate-200/80 dark:border-slate-700/60">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'incomplete' as const, label: `All Incomplete (${summaryStats.incompleteCount})` },
            { id: 'missing_kpi' as const, label: `Missing KPI (${summaryStats.missingKpiCount})` },
            { id: 'missing_status' as const, label: `Missing Status Report (${summaryStats.missingStatusCount})` },
            {
              id: 'missing_consultant' as const,
              label: `Missing Consultant Eval (${summaryStats.missingConsultantCount})`,
            },
            { id: 'completed' as const, label: `Completed (${summaryStats.completedCount})` },
            { id: 'all' as const, label: `All (${summaryStats.total})` },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilterMode(btn.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                filterMode === btn.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-600 dark:border-amber-600 shadow-2xs'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={includeClosedProjects}
              onChange={(e) => setIncludeClosedProjects(e.target.checked)}
              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
            />
            Include Completed/Closed
          </label>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter project, consultant..."
              className="pl-8 pr-3 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-zinc-200 outline-none focus:border-amber-500 w-48 sm:w-56"
            />
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900/20">
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-wider">
              <tr>
                <th className="px-3 py-2 w-8">#</th>
                <th className="px-3 py-2 min-w-[210px]">Project & Grouping</th>
                <th className="px-3 py-2 min-w-[160px]">Contractor & Consultant</th>
                <th className="px-3 py-2 min-w-[140px]">Monthly KPI Evaluation</th>
                <th className="px-3 py-2 min-w-[145px]">Monthly Status Report</th>
                <th className="px-3 py-2 min-w-[145px]">Consultant Performance Eval</th>
                <th className="px-3 py-2 text-center">Pending</th>
                {onSelectProject && <th className="px-3 py-2 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {displayedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={onSelectProject ? 8 : 7}
                    className="px-4 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {filterMode === 'incomplete'
                          ? `No incomplete projects found for ${periodInfo.monthFullName}.`
                          : `No projects match your current filter for ${periodInfo.monthFullName}.`}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                displayedRows.map((row, idx) => {
                  const { project, checklist, consultantName } = row;
                  return (
                    <tr
                      key={project.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-bold text-slate-400 text-[11px]">{idx + 1}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-extrabold text-slate-800 dark:text-zinc-100 leading-snug">
                          {project.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-bold text-slate-400">{project.id}</span>
                          <span>•</span>
                          <span>{project.programDirectorate || 'Southern'}</span>
                          <span>•</span>
                          <span>{project.pmo || 'PMO 1'}</span>
                        </div>
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="text-[11px] font-bold text-slate-700 dark:text-zinc-200 truncate max-w-[200px]">
                          {consultantName}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {project.contractor || 'Not Specified'}
                        </div>
                      </td>

                      {/* 1. Monthly KPI Evaluation */}
                      <td className="px-3 py-2.5">
                        {checklist.kpi.isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            {checklist.kpi.statusLabel}
                          </span>
                        ) : checklist.kpi.hasDraft ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {checklist.kpi.statusLabel}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            <XCircle className="w-3 h-3 shrink-0" />
                            Not Completed
                          </span>
                        )}
                      </td>

                      {/* 2. Monthly Status Report */}
                      <td className="px-3 py-2.5">
                        {checklist.statusReport.isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            {checklist.statusReport.statusLabel}
                          </span>
                        ) : checklist.statusReport.hasDraft ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {checklist.statusReport.statusLabel}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            <XCircle className="w-3 h-3 shrink-0" />
                            Not Completed
                          </span>
                        )}
                      </td>

                      {/* 3. Monthly Consultant Performance Evaluation */}
                      <td className="px-3 py-2.5">
                        {checklist.consultantEvaluation.isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            {checklist.consultantEvaluation.statusLabel}
                          </span>
                        ) : checklist.consultantEvaluation.hasDraft ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {checklist.consultantEvaluation.statusLabel}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            <XCircle className="w-3 h-3 shrink-0" />
                            Not Completed
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-black ${
                            checklist.missingCount === 0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : checklist.missingCount === 3
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                          }`}
                        >
                          {checklist.missingCount} / 3
                        </span>
                      </td>

                      {onSelectProject && (
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const targetTab = !checklist.kpi.isCompleted
                                ? 'kpiEditor'
                                : !checklist.statusReport.isCompleted
                                ? 'progressPlanEditor'
                                : 'consultant';
                              onSelectProject(project.id, false, targetTab);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold border border-indigo-200 dark:border-indigo-800 transition cursor-pointer"
                            title="Open project directly to complete pending evaluation"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
