import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Building2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderKanban,
  Search,
  X,
} from 'lucide-react';
import { DeptTimeRecord, IssueLogItem, Project, User } from '../types';
import { drawEraLogo } from '../lib/pdfReportEngine';
import { getDepartmentTimeRecords, getProjectIssuesList } from './IssueLogView';

interface GroupIssueLogSummaryViewProps {
  projects: Project[];
  currentUserObj: User;
  groupType: 'directorate' | 'pmo' | 'contractor' | 'consultant';
  selectedGroup: string;
  onSelectProject?: (projectId: string, autoOpenApprovals?: boolean, initialTab?: string) => void;
  drawUniversalSignatureBlock?: (doc: any, startY: number, orientation?: 'p' | 'l') => number;
}

interface PortfolioIssueRow {
  projectId: string;
  projectName: string;
  directorate: string;
  pmo: string;
  issue: IssueLogItem;
  descriptionText: string;
  deptRecords: DeptTimeRecord[];
  totalDays: number;
}

const isExcludedResolvedOrApproved = (status: string): boolean => {
  const s = (status || '').toLowerCase();
  return (
    s.includes('resolved') ||
    s.includes('approved') ||
    s.includes('rejected') ||
    s.includes('closed')
  );
};

const computeIssueTotalDays = (item: IssueLogItem, deptRecords: DeptTimeRecord[]): number => {
  const sumDept = deptRecords.reduce((sum, r) => sum + (r.daysTaken || 0), 0);
  if (item.submittedDate) {
    const start = new Date(item.submittedDate);
    const now = new Date();
    if (!isNaN(start.getTime())) {
      const diffDays = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
      return Math.max(diffDays, sumDept);
    }
  }
  return sumDept;
};

const getPriorityTextClass = (priority: string): string => {
  switch (priority) {
    case 'Critical':
      return 'text-rose-700 dark:text-rose-400';
    case 'High':
      return 'text-orange-700 dark:text-orange-400';
    case 'Medium':
      return 'text-amber-700 dark:text-amber-400';
    case 'Low':
      return 'text-emerald-700 dark:text-emerald-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
};

const getStatusPillClass = (status: string): string => {
  if (status.includes('Transferred') || status.includes('Escalated')) {
    return 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200 dark:border-purple-800';
  }
  if (status.includes('Progress') || status.includes('Evaluation')) {
    return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800';
  }
  return 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800';
};

export default function GroupIssueLogSummaryView({
  projects,
  currentUserObj,
  groupType,
  selectedGroup,
  onSelectProject,
  drawUniversalSignatureBlock,
}: GroupIssueLogSummaryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [viewTab, setViewTab] = useState<'issues' | 'departments'>('issues');

  // Flatten all open/unresolved issues across the selected project group (exclude Approved & Resolved)
  const allPortfolioIssueRows = useMemo<PortfolioIssueRow[]>(() => {
    const rows: PortfolioIssueRow[] = [];
    projects.forEach((project) => {
      const issues = getProjectIssuesList(project);
      issues.forEach((issue) => {
        if (isExcludedResolvedOrApproved(issue.currentStatus)) return;
        const deptRecords = getDepartmentTimeRecords(issue);
        const totalDays = computeIssueTotalDays(issue, deptRecords);
        const desc = (issue.initialDescription || issue.latestProgressSummary || '').trim();
        rows.push({
          projectId: project.id,
          projectName: project.name,
          directorate: project.programDirectorate || 'Unspecified Directorate',
          pmo: project.pmo || 'Unspecified PMO',
          issue,
          descriptionText: desc || issue.title,
          deptRecords,
          totalDays,
        });
      });
    });

    const priorityRank: Record<string, number> = { Critical: 1, High: 2, Medium: 3, Low: 4 };
    return rows.sort((a, b) => {
      const pDiff = (priorityRank[a.issue.priority] || 5) - (priorityRank[b.issue.priority] || 5);
      if (pDiff !== 0) return pDiff;
      return b.totalDays - a.totalDays;
    });
  }, [projects]);

  // Unique list of departments across all matching open issues
  const allDepartments = useMemo(() => {
    const deptSet = new Set<string>();
    allPortfolioIssueRows.forEach((row) => {
      row.deptRecords.forEach((rec) => {
        if (rec.department?.trim()) {
          deptSet.add(rec.department.trim());
        }
      });
    });
    return Array.from(deptSet).sort((a, b) => a.localeCompare(b));
  }, [allPortfolioIssueRows]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPortfolioIssueRows.filter((row) => {
      if (departmentFilter !== 'All') {
        const hasDept = row.deptRecords.some((d) => d.department.trim() === departmentFilter);
        if (!hasDept) return false;
      }

      if (statusFilter !== 'All' && row.issue.currentStatus !== statusFilter) {
        return false;
      }

      if (priorityFilter !== 'All' && row.issue.priority !== priorityFilter) {
        return false;
      }

      if (q) {
        const haystack = [
          row.projectName,
          row.directorate,
          row.pmo,
          row.issue.issueCode,
          row.issue.title,
          row.descriptionText,
          row.issue.currentStatus,
          row.issue.category,
          ...row.deptRecords.map((d) => d.department),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allPortfolioIssueRows, departmentFilter, statusFilter, priorityFilter, searchQuery]);

  // Aggregated Department Summary across filtered open rows
  const departmentSummaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        department: string;
        projectNames: Set<string>;
        issueKeys: Set<string>;
        activeCount: number;
        transferredCount: number;
        transferDaysSum: number;
        totalDays: number;
        assignmentsCount: number;
      }
    >();

    filteredRows.forEach((row) => {
      row.deptRecords.forEach((rec) => {
        const deptName = (rec.department || 'Unassigned Department').trim();
        if (!map.has(deptName)) {
          map.set(deptName, {
            department: deptName,
            projectNames: new Set(),
            issueKeys: new Set(),
            activeCount: 0,
            transferredCount: 0,
            transferDaysSum: 0,
            totalDays: 0,
            assignmentsCount: 0,
          });
        }
        const entry = map.get(deptName)!;
        entry.projectNames.add(row.projectName);
        entry.issueKeys.add(`${row.projectId}:${row.issue.id}`);
        entry.totalDays += rec.daysTaken;
        entry.assignmentsCount += 1;

        if (rec.status === 'Transferred') {
          entry.transferredCount += 1;
          entry.transferDaysSum += rec.daysTaken;
        } else {
          entry.activeCount += 1;
        }
      });
    });

    return Array.from(map.values())
      .map((e) => ({
        department: e.department,
        projectsCount: e.projectNames.size,
        issuesCount: e.issueKeys.size,
        activeCount: e.activeCount,
        transferredCount: e.transferredCount,
        avgTransferDays: e.transferredCount > 0 ? Math.round(e.transferDaysSum / e.transferredCount) : null,
        totalDays: e.totalDays,
        avgDays: e.assignmentsCount > 0 ? Math.round(e.totalDays / e.assignmentsCount) : 0,
      }))
      .sort((a, b) => b.totalDays - a.totalDays || b.issuesCount - a.issuesCount);
  }, [filteredRows]);

  const kpiStats = useMemo(() => {
    const totalIssues = filteredRows.length;
    const criticalOrHigh = filteredRows.filter(
      (r) => r.issue.priority === 'Critical' || r.issue.priority === 'High'
    ).length;
    const transferredIssues = filteredRows.filter((r) => (r.issue.transfers?.length || 0) > 0).length;
    const totalTransfers = filteredRows.reduce((s, r) => s + (r.issue.transfers?.length || 0), 0);
    const avgTotalDays =
      totalIssues > 0
        ? Math.round(filteredRows.reduce((s, r) => s + r.totalDays, 0) / totalIssues)
        : 0;
    const projectsWithIssues = new Set(filteredRows.map((r) => r.projectId)).size;

    return {
      totalIssues,
      criticalOrHigh,
      transferredIssues,
      totalTransfers,
      avgTotalDays,
      departmentsCount: departmentSummaryRows.length,
      projectsWithIssues,
    };
  }, [filteredRows, departmentSummaryRows]);

  const handleExportCSV = () => {
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const headers = [
      'Project Name',
      'Issue Description',
      'Issue Status',
      'Days for Each Department',
      'Total Open Days',
      'Priority',
      'Issue Code',
      'Submitted Date',
    ];

    const lines = [headers.map(escapeCsv).join(',')];
    filteredRows.forEach((row) => {
      const deptDaysStr = row.deptRecords
        .map((d) => `${d.department}: ${d.daysTaken}d (${d.status})`)
        .join(' -> ');
      const descCombined =
        row.descriptionText && row.descriptionText !== row.issue.title
          ? `${row.issue.title} — ${row.descriptionText}`
          : row.issue.title;
      lines.push(
        [
          row.projectName,
          descCombined,
          row.issue.currentStatus,
          deptDaysStr,
          row.totalDays,
          row.issue.priority,
          row.issue.issueCode,
          row.issue.submittedDate,
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ERA_Group_Open_Issue_Summary_${selectedGroup.replace(/[^a-zA-Z0-9-]/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'l', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let pageCount = 1;

    const drawHeaderFooter = () => {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(30, 16, pageWidth - 60, pageHeight - 32, 4, 4, 'S');

      doc.setDrawColor(37, 99, 235);
      doc.setLineWidth(3);
      doc.line(40, 25, pageWidth - 40, 25);

      drawEraLogo(doc, 40, 28, 26, {
        withContainer: true,
        containerBg: [255, 255, 255],
        containerBorder: [226, 232, 240],
        borderRadius: 3,
      });

      const dsW = 155;
      const dsX = pageWidth - 40 - dsW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.75);
      doc.roundedRect(dsX, 28, dsW, 26, 3, 3, 'DF');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text('OPEN ISSUES SUMMARY', dsX + 6, 35);

      doc.setFontSize(8);
      doc.setTextColor(37, 99, 235);
      doc.text(`${kpiStats.totalIssues} OPEN · ${kpiStats.departmentsCount} DEPTS`, dsX + 6, 44);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `GENERATED: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`,
        dsX + 6,
        51
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text('ETHIOPIAN ROADS ADMINISTRATION (ERA) • GROUP OPEN ISSUE LOG SUMMARY', 72, 39);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const subText = `EXCLUDES APPROVED & RESOLVED ISSUES • SCOPE: ${groupType.toUpperCase()} (${selectedGroup.toUpperCase()}) • PREPARED BY: ${(currentUserObj?.username || 'SYSTEM').toUpperCase()}`;
      doc.text(doc.splitTextToSize(subText, dsX - 84)[0] || subText, 72, 50);

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.75);
      doc.line(40, 58, pageWidth - 40, 58);
      doc.line(40, pageHeight - 40, pageWidth - 40, pageHeight - 40);

      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text('ERA GROUP PORTFOLIO OPEN ISSUE LOG & DEPARTMENT DAYS SUMMARY', 40, pageHeight - 25);
      doc.setFont('helvetica', 'bold');
      doc.text(`Page ${pageCount}`, pageWidth - 65, pageHeight - 25);
    };

    drawHeaderFooter();

    // Summary KPI boxes
    const cardY = 66;
    const cardH = 42;
    const gap = 8;
    const totalW = pageWidth - 80;
    const cardW = (totalW - gap * 3) / 4;
    const cards = [
      {
        title: 'OPEN PORTFOLIO ISSUES',
        value: `${kpiStats.totalIssues} Issues`,
        sub: `Across ${kpiStats.projectsWithIssues} project(s)`,
        accent: [30, 41, 59] as [number, number, number],
      },
      {
        title: 'CRITICAL / HIGH PRIORITY',
        value: `${kpiStats.criticalOrHigh} Urgent`,
        sub: `${kpiStats.totalTransfers} department transfer(s)`,
        accent: [185, 28, 28] as [number, number, number],
      },
      {
        title: 'DEPARTMENTS TRACKED',
        value: `${kpiStats.departmentsCount} Departments`,
        sub: 'Handling active reviews & escalations',
        accent: [124, 58, 237] as [number, number, number],
      },
      {
        title: 'AVG OPEN DURATION',
        value: `${kpiStats.avgTotalDays} Days`,
        sub: 'Mean open days per unresolved issue',
        accent: [180, 83, 9] as [number, number, number],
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

      doc.setFontSize(10.5);
      doc.setTextColor(c.accent[0], c.accent[1], c.accent[2]);
      doc.text(c.value, cx + 8, cardY + 26);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.sub, cx + 8, cardY + 37);
    });

    // Main Table Columns matching exact 4 columns: Project Name | Issue Description | Issue Status | Days for Each Department
    const col = {
      idx: { x: 40, w: 24 },
      project: { x: 64, w: 155 },
      desc: { x: 219, w: 265 },
      status: { x: 484, w: 112 },
      depts: { x: 596, w: 205 },
    };

    const drawIssuesHeader = (y: number) => {
      doc.setFillColor(15, 23, 42);
      doc.rect(40, y, pageWidth - 80, 24, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text('#', col.idx.x + 6, y + 15);
      doc.text('PROJECT NAME', col.project.x + 6, y + 15);
      doc.text('ISSUE DESCRIPTION', col.desc.x + 6, y + 15);
      doc.text('ISSUE STATUS', col.status.x + 6, y + 15);
      doc.text('DAYS FOR EACH DEPARTMENT', col.depts.x + 6, y + 15);
    };

    let curY = 118;
    drawIssuesHeader(curY);
    curY += 24;

    if (filteredRows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('No open or unresolved issues found for the selected group and filter criteria.', 48, curY + 24);
      curY += 40;
    } else {
      filteredRows.forEach((row, idx) => {
        const projLines = doc.splitTextToSize(row.projectName, col.project.w - 12);
        const titleLine = `[${row.issue.issueCode} · ${row.issue.priority}] ${row.issue.title}`;
        const descCombo =
          row.descriptionText && row.descriptionText !== row.issue.title
            ? `${titleLine} — ${row.descriptionText}`
            : titleLine;
        const descLines = doc.splitTextToSize(descCombo, col.desc.w - 12).slice(0, 6);
        const statusLines = doc.splitTextToSize(row.issue.currentStatus, col.status.w - 12);
        const deptStrings = [
          ...row.deptRecords.map((d, i) => `${i + 1}. ${d.department}: ${d.daysTaken}d (${d.status})`),
          `Total Open: ${row.totalDays} days`,
        ];
        const deptLines = deptStrings.flatMap((ds) => doc.splitTextToSize(ds, col.depts.w - 12));

        const maxLines = Math.max(projLines.length, descLines.length, statusLines.length, deptLines.length, 1);
        const rowH = Math.max(28, maxLines * 9.5 + 12);

        if (curY + rowH > pageHeight - 52) {
          doc.addPage();
          pageCount += 1;
          drawHeaderFooter();
          curY = 66;
          drawIssuesHeader(curY);
          curY += 24;
        }

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(40, curY, pageWidth - 80, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.5);
        doc.line(40, curY + rowH, pageWidth - 40, curY + rowH);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(String(idx + 1), col.idx.x + 6, curY + 13);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        projLines.forEach((l: string, i: number) => {
          doc.text(l, col.project.x + 6, curY + 13 + i * 9.5);
        });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);
        descLines.forEach((l: string, i: number) => {
          doc.text(l, col.desc.x + 6, curY + 13 + i * 9.5);
        });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(51, 65, 85);
        statusLines.forEach((l: string, i: number) => {
          doc.text(l, col.status.x + 6, curY + 13 + i * 9.5);
        });

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);
        deptLines.forEach((l: string, i: number) => {
          if (i === deptLines.length - 1) doc.setFont('helvetica', 'bold');
          doc.text(l, col.depts.x + 6, curY + 13 + i * 9.5);
        });

        curY += rowH;
      });
    }

    if (drawUniversalSignatureBlock) {
      drawUniversalSignatureBlock(doc, curY + 14, 'l');
    }

    doc.save(`ERA_Group_Open_Issue_Summary_${selectedGroup.replace(/[^a-zA-Z0-9-]/g, '_')}.pdf`);
  };

  const hasFilters =
    searchQuery.trim() !== '' ||
    departmentFilter !== 'All' ||
    statusFilter !== 'All' ||
    priorityFilter !== 'All';

  return (
    <div className="space-y-3">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Open Portfolio Issues
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpiStats.totalIssues}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              across {kpiStats.projectsWithIssues} project{kpiStats.projectsWithIssues === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Critical / High Priority
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
              {kpiStats.criticalOrHigh}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              requiring escalation
            </span>
          </div>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Departments Involved
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono tabular-nums text-purple-700 dark:text-purple-400">
              {kpiStats.departmentsCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {kpiStats.totalTransfers} transfer{kpiStats.totalTransfers === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
            Avg Open Duration
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpiStats.avgTotalDays}d
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              excludes approved &amp; resolved
            </span>
          </div>
        </div>
      </div>

      {/* Filters, View Toggle & Export Toolbar */}
      <div className="bg-slate-50/80 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project, issue, status, or department..."
                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-xs outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Filter by department"
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none cursor-pointer max-w-[240px]"
            >
              <option value="All">All Departments ({allDepartments.length})</option>
              {allDepartments.map((dept, idx) => (
                <option key={`grp-dept-opt-${dept}-${idx}`} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="All">Status: All Open</option>
              <option value="Submitted / Under Review">Submitted / Under Review</option>
              <option value="In Progress / Evaluation">In Progress / Evaluation</option>
              <option value="Transferred / Escalated">Transferred / Escalated</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by priority"
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="All">Priority: All</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDepartmentFilter('All');
                  setStatusFilter('All');
                  setPriorityFilter('All');
                }}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer px-1"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setViewTab('issues')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  viewTab === 'issues'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Issues Summary ({filteredRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewTab('departments')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition ${
                  viewTab === 'departments'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                By Department ({departmentSummaryRows.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={filteredRows.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              disabled={projects.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Table */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        {viewTab === 'issues' ? (
          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full min-w-[960px] table-fixed text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3.5 w-[20%] font-semibold text-[11px] uppercase tracking-wider">
                    Project Name
                  </th>
                  <th className="px-4 py-3.5 w-[35%] font-semibold text-[11px] uppercase tracking-wider">
                    Issue Description
                  </th>
                  <th className="px-4 py-3.5 w-[17%] font-semibold text-[11px] uppercase tracking-wider">
                    Issue Status
                  </th>
                  <th className="px-4 py-3.5 w-[28%] font-semibold text-[11px] uppercase tracking-wider">
                    Days for Each Department
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-10 text-center text-slate-500 dark:text-slate-400">
                      <FolderKanban className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        {allPortfolioIssueRows.length === 0
                          ? 'No open or unresolved issues across the selected projects'
                          : 'No open issues match your current filters'}
                      </p>
                      <p className="text-[11px] mt-1">
                        Approved and resolved issues are excluded from this summary.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => (
                    <tr
                      key={`grp-iss-${row.projectId}-${row.issue.id}-${idx}`}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-900/30 transition-colors align-top"
                    >
                      {/* Project Name */}
                      <td className="px-4 py-3.5 space-y-1">
                        {onSelectProject ? (
                          <button
                            type="button"
                            onClick={() => onSelectProject(row.projectId, false, 'issues')}
                            className="text-left font-semibold text-[13px] text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-start gap-1 cursor-pointer leading-snug"
                            title="Open project Issue Log"
                          >
                            <span>{row.projectName}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 mt-1" />
                          </button>
                        ) : (
                          <div className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 leading-snug">
                            {row.projectName}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.directorate} &middot; {row.pmo}
                        </div>
                      </td>

                      {/* Issue Description */}
                      <td className="px-4 py-3.5 space-y-1.5">
                        <div className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 leading-snug">
                          {row.issue.title}
                        </div>
                        {row.descriptionText && row.descriptionText !== row.issue.title && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                            {row.descriptionText}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                          <span className="font-mono font-medium text-blue-600 dark:text-blue-400">
                            {row.issue.issueCode}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span className={`font-semibold ${getPriorityTextClass(row.issue.priority)}`}>
                            {row.issue.priority} Priority
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{row.issue.category}</span>
                        </div>
                      </td>

                      {/* Issue Status */}
                      <td className="px-4 py-3.5 space-y-1.5">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${getStatusPillClass(
                            row.issue.currentStatus
                          )}`}
                        >
                          {row.issue.currentStatus}
                        </span>
                        {row.issue.currentStage && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {row.issue.currentStage}
                          </div>
                        )}
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          Logged {row.issue.submittedDate}
                        </div>
                      </td>

                      {/* Days for Each Department */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-1.5">
                          {row.deptRecords.map((rec, dIdx) => (
                            <div
                              key={`grp-dept-rec-${row.issue.id}-${dIdx}`}
                              className="flex items-start justify-between gap-3 text-[11.5px] pb-1.5 border-b border-slate-100 dark:border-slate-700/50 last:border-b-0 last:pb-0"
                            >
                              <span className="font-medium text-slate-800 dark:text-slate-200 flex items-start gap-1.5 min-w-0 leading-snug">
                                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <span>
                                  {row.deptRecords.length > 1 ? `${dIdx + 1}. ` : ''}
                                  {rec.department}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-right">
                                <strong className="text-slate-900 dark:text-white">{rec.daysTaken}d</strong>{' '}
                                <span
                                  className={
                                    rec.status === 'Transferred'
                                      ? 'text-purple-600 dark:text-purple-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }
                                >
                                  ({rec.status})
                                </span>
                              </span>
                            </div>
                          ))}
                          <div className="pt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center justify-between">
                            <span>Total Open Duration</span>
                            <strong className="text-slate-800 dark:text-slate-200">{row.totalDays} days</strong>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full min-w-[820px] text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider">Department Name</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Projects</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Open Issues</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Active Here</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Transferred Out</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Avg Days to Transfer</th>
                  <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-right">Total Dept Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {departmentSummaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-slate-500 dark:text-slate-400">
                      No open department issue records found for the current filters.
                    </td>
                  </tr>
                ) : (
                  departmentSummaryRows.map((dRow, idx) => (
                    <tr
                      key={`grp-dept-summary-${dRow.department}-${idx}`}
                      onClick={() => {
                        setDepartmentFilter(dRow.department);
                        setViewTab('issues');
                      }}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-900/30 transition-colors cursor-pointer"
                      title={`Click to view open issues handled by ${dRow.department}`}
                    >
                      <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                        {dRow.department}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {dRow.projectsCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {dRow.issuesCount}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <span className={dRow.activeCount > 0 ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-400'}>
                          {dRow.activeCount}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        <span className={dRow.transferredCount > 0 ? 'font-semibold text-purple-700 dark:text-purple-400' : 'text-slate-400'}>
                          {dRow.transferredCount}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {dRow.avgTransferDays !== null ? `${dRow.avgTransferDays}d` : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {dRow.totalDays}d{' '}
                        <span className="text-[11px] font-normal text-slate-400">({dRow.avgDays}d avg)</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
