import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  Search,
  Truck
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { Project, User } from '../types';
import { computeGroupEquipmentSummary } from '../lib/equipmentFleetRegistry';
import {
  drawSafeTable,
  drawStandardPdfPageFrame,
  drawUniversalSignatureBlock,
  STRICT_1_INCH_MARGIN
} from '../lib/pdfReportEngine';

interface GroupEquipmentSummaryReportProps {
  projects: Project[];
  currentUserObj?: User | null;
}

type GroupDim = 'all' | 'directorate' | 'contractor' | 'consultant' | 'region';

function getProjectGroupValue(p: Project, dim: GroupDim): string {
  if (dim === 'directorate') return (p.programDirectorate || 'Unassigned').trim();
  if (dim === 'contractor') return (p.contractor || 'Unassigned').trim();
  if (dim === 'consultant') return (p.supervisionConsultant?.firmName || p.consultant || 'Unassigned').trim();
  if (dim === 'region') {
    const r = p.regionalState;
    if (Array.isArray(r)) return r.filter(Boolean).join(', ').trim() || 'Unassigned';
    return (r || 'Unassigned').trim();
  }
  return 'All';
}

export const GroupEquipmentSummaryReport: React.FC<GroupEquipmentSummaryReportProps> = ({
  projects,
  currentUserObj
}) => {
  const [groupDim, setGroupDim] = useState<GroupDim>('all');
  const [selectedGroupVal, setSelectedGroupVal] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedTypeKey, setExpandedTypeKey] = useState<string | null>(null);

  const availableGroupOptions = useMemo(() => {
    if (groupDim === 'all') return [];
    const vals = new Set<string>();
    projects.forEach(p => vals.add(getProjectGroupValue(p, groupDim)));
    return Array.from(vals).sort((a, b) => a.localeCompare(b));
  }, [projects, groupDim]);

  const filteredProjects = useMemo(() => {
    if (groupDim === 'all' || selectedGroupVal === 'ALL') return projects;
    return projects.filter(p => getProjectGroupValue(p, groupDim) === selectedGroupVal);
  }, [projects, groupDim, selectedGroupVal]);

  const summary = useMemo(
    () => computeGroupEquipmentSummary(filteredProjects),
    [filteredProjects]
  );

  const filteredTypes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return summary.equipmentTypes;
    return summary.equipmentTypes.filter(row => {
      if (row.equipmentType.toLowerCase().includes(q)) return true;
      return row.units.some(
        u =>
          u.plateNumber.toLowerCase().includes(q) ||
          u.projectName.toLowerCase().includes(q)
      );
    });
  }, [summary.equipmentTypes, searchTerm]);

  const scopeLabel = useMemo(() => {
    if (groupDim === 'all' || selectedGroupVal === 'ALL') return 'All Active Portfolio Projects';
    const dimTitle = groupDim.charAt(0).toUpperCase() + groupDim.slice(1);
    return `${dimTitle}: ${selectedGroupVal}`;
  }, [groupDim, selectedGroupVal]);

  const handleExportCsv = () => {
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [
      [esc('ERA Group Equipment Summary Report (By Equipment Type - In Number)')].join(','),
      [esc(`Scope: ${scopeLabel}`), esc(`Generated: ${new Date().toISOString().slice(0, 10)}`)].join(','),
      '',
      [esc('--- SUMMARY BY EQUIPMENT TYPE (IN NUMBER) ---')].join(','),
      ['Equipment Type', 'Planned (No.)', 'Active On Site (No.)', 'Deficiency (No.)', 'Readiness (%)', 'Removed (No.)', 'Projects Using', 'Active Plate Numbers'].map(esc).join(','),
      ...summary.equipmentTypes.map(r =>
        [
          r.equipmentType,
          r.plannedCount,
          r.activeCount,
          r.deficiencyCount,
          `${r.readinessPct}%`,
          r.removedCount,
          r.projectCount,
          r.units.filter(u => u.active).map(u => `${u.plateNumber} (${u.projectName})`).join('; ')
        ].map(esc).join(',')
      ),
      [
        'TOTAL',
        summary.totalPlanned,
        summary.totalActive,
        summary.totalDeficiency,
        `${summary.overallReadinessPct}%`,
        summary.totalRemoved,
        summary.projectsWithEquipment,
        ''
      ].map(esc).join(',')
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Group_Equipment_Summary_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    let pageNo = 1;
    const drawFrame = (pNo: number) =>
      drawStandardPdfPageFrame(doc, pNo, 0, {
        title: 'GROUP EQUIPMENT SUMMARY REPORT',
        subtitle: `By Equipment Type (In Number) · ${scopeLabel} · ${new Date().toISOString().slice(0, 10)}`,
        margin: STRICT_1_INCH_MARGIN
      });

    let frame = drawFrame(pageNo);
    let curY = frame.contentY;
    const contentX = frame.contentX;
    const contentWidth = frame.contentWidth;

    // Summary KPI strip
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Projects: ${summary.totalProjects} (${summary.projectsWithEquipment} with active fleet)   |   Equipment Types: ${summary.equipmentTypes.length}   |   Planned: ${summary.totalPlanned} No.   |   Active On Site: ${summary.totalActive} No.   |   Deficiency: ${summary.totalDeficiency} No.   |   Removed: ${summary.totalRemoved} No.   |   Readiness: ${summary.overallReadinessPct}%`,
      contentX,
      curY + 10
    );
    curY += 22;

    // Table 1: Summary by Equipment Type
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 64, 175);
    doc.text('EQUIPMENT SUMMARY BY TYPE (IN NUMBER)', contentX, curY);
    curY += 8;

    const typeRows = [
      ...summary.equipmentTypes.map(r => ({
        type: r.equipmentType,
        planned: String(r.plannedCount),
        active: String(r.activeCount),
        deficiency: String(r.deficiencyCount),
        readiness: `${r.readinessPct}%`,
        removed: String(r.removedCount),
        projects: String(r.projectCount),
        plates: r.units.filter(u => u.active).map(u => u.plateNumber).slice(0, 12).join(', ') +
          (r.activeCount > 12 ? ` (+${r.activeCount - 12} more)` : '')
      })),
      {
        type: 'GRAND TOTAL',
        planned: String(summary.totalPlanned),
        active: String(summary.totalActive),
        deficiency: String(summary.totalDeficiency),
        readiness: `${summary.overallReadinessPct}%`,
        removed: String(summary.totalRemoved),
        projects: String(summary.projectsWithEquipment),
        plates: `${summary.totalActive} unique active unit(s) across portfolio`
      }
    ];

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [15, 23, 42],
      headerTextColor: [255, 255, 255],
      headerFontSize: 7.2,
      fontSize: 6.8,
      rowPadding: 3,
      columns: [
        { header: 'Equipment Type / Name', dataKey: 'type', widthPercent: 24, align: 'left' },
        { header: 'Planned (No.)', dataKey: 'planned', widthPercent: 9, align: 'right' },
        { header: 'Active (No.)', dataKey: 'active', widthPercent: 9, align: 'right' },
        { header: 'Deficiency (No.)', dataKey: 'deficiency', widthPercent: 10, align: 'right' },
        { header: 'Readiness', dataKey: 'readiness', widthPercent: 8, align: 'right' },
        { header: 'Removed', dataKey: 'removed', widthPercent: 7, align: 'right' },
        { header: 'Projects', dataKey: 'projects', widthPercent: 7, align: 'right' },
        { header: 'Active Plate Numbers', dataKey: 'plates', widthPercent: 26, align: 'left' }
      ],
      rows: typeRows,
      onPageBreak: () => {
        pageNo += 1;
        frame = drawFrame(pageNo);
        return frame.contentY;
      }
    });

    if (curY + 95 > frame.contentBottom) {
      pageNo += 1;
      doc.addPage();
      frame = drawFrame(pageNo);
      curY = frame.contentY;
    }

    drawUniversalSignatureBlock(doc, currentUserObj || undefined, {
      y: curY + 18,
      margin: contentX,
      contentWidth,
      orientation: 'landscape'
    });

    doc.save(`Group_Equipment_Summary_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="w-full space-y-4">
      {/* Controls & Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Group Equipment Summary Report (In Number by Equipment Type)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Each registered plate number is exclusive to one active project site at a time until removed. Similar or plural names (e.g., <strong>Dump Truck / Dump Trucks</strong>, <strong>Jack Hammer / Jackhammer</strong>) are counted together as one type, while <strong>Chain vs Wheel Excavators</strong>, <strong>Excavator with Jackhammer</strong>, and <strong>Single vs Double Drum Rollers (with tonnage)</strong> are counted separately across <strong>{scopeLabel}</strong>.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={summary.equipmentTypes.length === 0 && summary.projectRows.length === 0}
              className="px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-40 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" /> Export PDF
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={summary.equipmentTypes.length === 0 && summary.projectRows.length === 0}
              className="px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 disabled:opacity-40 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Filter className="w-3.5 h-3.5" /> Group By:
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
            {([
              { id: 'all', label: 'All Projects' },
              { id: 'directorate', label: 'Directorate' },
              { id: 'contractor', label: 'Contractor' },
              { id: 'consultant', label: 'Consultant' },
              { id: 'region', label: 'Region' }
            ] as const).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGroupDim(opt.id);
                  setSelectedGroupVal('ALL');
                }}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  groupDim === opt.id
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {groupDim !== 'all' && (
            <select
              value={selectedGroupVal}
              onChange={e => setSelectedGroupVal(e.target.value)}
              className="text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="ALL">All ({availableGroupOptions.length})</option>
              {availableGroupOptions.map(v => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          )}

          <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search equipment type, plate, project..."
              className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:ring-2 focus:ring-sky-500/30"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-slate-500">Projects</div>
          <div className="text-lg font-black font-mono text-slate-900 dark:text-white mt-0.5">
            {summary.totalProjects}
          </div>
          <div className="text-[10px] text-slate-500">{summary.projectsWithEquipment} with active fleet</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-slate-500">Equipment Types</div>
          <div className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
            {summary.equipmentTypes.length}
          </div>
          <div className="text-[10px] text-slate-500">Distinct categories</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-slate-500">Planned (No.)</div>
          <div className="text-lg font-black font-mono text-slate-800 dark:text-slate-100 mt-0.5">
            {summary.totalPlanned}
          </div>
          <div className="text-[10px] text-slate-500">From Mobilization</div>
        </div>
        <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">Active On Site (No.)</div>
          <div className="text-lg font-black font-mono text-sky-700 dark:text-sky-300 mt-0.5">
            {summary.totalActive}
          </div>
          <div className="text-[10px] text-sky-600/80 dark:text-sky-400">Unique active plates</div>
        </div>
        <div className="bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Deficiency (No.)</div>
          <div className="text-lg font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
            {summary.totalDeficiency}
          </div>
          <div className="text-[10px] text-rose-600/80 dark:text-rose-400">Shortage vs. plan</div>
        </div>
        <div className="bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3">
          <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Readiness %</div>
          <div className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-300 mt-0.5">
            {summary.overallReadinessPct}%
          </div>
          <div className="text-[10px] text-slate-500">{summary.totalRemoved} removed</div>
        </div>
      </div>

      {/* Summary by Equipment Type (in Number) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-wide text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Truck className="w-3.5 h-3.5 text-sky-600" />
            Equipment Summary by Type (In Number)
          </h4>
          <span className="text-[11px] text-slate-500">Click any row to view plate numbers &amp; assigned projects</span>
        </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/80 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                  <th className="p-2.5 w-8"></th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 min-w-[200px]">Equipment Type / Name</th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right w-28">Planned (No.)</th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right w-32 bg-sky-50/70 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300">Active On Site (No.)</th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right w-28 bg-rose-50/60 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">Deficiency (No.)</th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right w-24">Readiness %</th>
                  <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right w-24">Removed (No.)</th>
                  <th className="p-2.5 text-right w-28">Projects Using</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTypes.length > 0 ? filteredTypes.map(row => {
                  const isOpen = expandedTypeKey === row.typeKey;
                  return (
                    <React.Fragment key={row.typeKey}>
                      <tr
                        onClick={() => setExpandedTypeKey(isOpen ? null : row.typeKey)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition"
                      >
                        <td className="p-2.5 text-center text-slate-400">
                          {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100">
                          {row.equipmentType}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {row.plannedCount}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono font-black text-sky-700 dark:text-sky-300 bg-sky-50/40 dark:bg-sky-950/20">
                          {row.activeCount}
                        </td>
                        <td className={`p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono font-bold bg-rose-50/30 dark:bg-rose-950/20 ${row.deficiencyCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {row.deficiencyCount}
                        </td>
                        <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono font-bold text-slate-700 dark:text-slate-200">
                          {row.readinessPct}%
                        </td>
                        <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono text-slate-500">
                          {row.removedCount}
                        </td>
                        <td className="p-2.5 text-right font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {row.projectCount}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/80 dark:bg-slate-800/30">
                          <td colSpan={8} className="p-3 border-b border-slate-200 dark:border-slate-700">
                            {row.units.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {row.units.map(u => (
                                  <div
                                    key={`${u.projectId}_${u.plateNumber}`}
                                    className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                      u.active
                                        ? 'bg-white dark:bg-slate-900 border-sky-200 dark:border-sky-800'
                                        : 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 opacity-75'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                        <span>{u.plateNumber}</span>
                                        {u.excavatorType && (
                                          <span className="font-sans px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                            {u.excavatorType}
                                          </span>
                                        )}
                                        {(u.rollerDrumType || u.rollerTonnage) && (
                                          <span className="font-sans px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                            {[u.rollerDrumType, u.rollerTonnage ? `${u.rollerTonnage} Ton` : ''].filter(Boolean).join(' · ')}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-slate-600 dark:text-slate-300 truncate">
                                        {u.projectName}
                                      </div>
                                      {u.typeCapacity && (
                                        <div className="text-[10px] text-slate-400 truncate">{u.typeCapacity}</div>
                                      )}
                                    </div>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                                        u.active
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      {u.active ? 'Active' : `Removed ${u.removedDate || ''}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-400 italic">
                                No plate numbers registered yet for {row.equipmentType}.
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                }) : (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-400 italic">
                      No equipment data found in the selected group.
                    </td>
                  </tr>
                )}
              </tbody>
              {filteredTypes.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 dark:bg-slate-800 font-black text-xs border-t-2 border-slate-300 dark:border-slate-600">
                    <td className="p-2.5"></td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700">GRAND TOTAL</td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono">{summary.totalPlanned}</td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono text-sky-700 dark:text-sky-300">{summary.totalActive}</td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono text-rose-600 dark:text-rose-400">{summary.totalDeficiency}</td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono">{summary.overallReadinessPct}%</td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right font-mono">{summary.totalRemoved}</td>
                    <td className="p-2.5 text-right font-mono">{summary.projectsWithEquipment}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
    </div>
  );
};
