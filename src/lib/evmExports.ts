import { Project, formatAccounting } from '../types';
import { EacScenarioResult, EvmMetrics } from './evmCalculations';
import { EvmProfessionalEvaluation } from './evmEvaluation';

export interface EvmExportContext {
  project: Project;
  evm: EvmMetrics;
  evaluation: EvmProfessionalEvaluation;
  revisedBudget: number;
  activeScenario: EacScenarioResult;
}

function safeFileSlug(project: Project): string {
  return (project.name || project.id || 'Project')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'Project';
}

function safeNum(val: number | null | undefined, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function fmtIdx(val: number | null | undefined, digits = 3, naText = 'N/A'): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return naText;
  return val.toFixed(digits);
}

function fmtBr(val: number | null | undefined): string {
  return formatAccounting(safeNum(val), 'Br.');
}

function xmlEsc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDateLabel(): string {
  return new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function exportEvmCsv(ctx: EvmExportContext): void {
  const { project, evm, evaluation, revisedBudget, activeScenario } = ctx;
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const rows: Array<[string, string, string]> = [
    ['Metric', 'Acronym', 'Value'],
    ['Project', 'PROJECT', project.name || project.id || ''],
    ['Report Date', 'DATE', formatDateLabel()],
    ['Budget (Revised Contract Amount)', 'REV-BAC', fmtBr(revisedBudget)],
    ['Planned Value (Original Budget)', 'BAC', fmtBr(evm.BAC)],
    ...(evm.isOriginalBudgetExhausted
      ? ([
          ['Budget Threshold (Original + 20%)', 'CAP (120%)', fmtBr(evm.budgetThreshold)],
          ['Remaining Threshold Funds', 'REM (120%)', fmtBr(evm.remainingFundsThreshold)],
        ] as Array<[string, string, string]>)
      : []),
    ['Planned Value to Date', 'PV (to date)', fmtBr(evm.PV)],
    ['Earned Value', 'EV', fmtBr(evm.EV)],
    ['Actual Cost (IPC + 15% VAT)', 'AC', fmtBr(evm.AC)],
    ['Cost Variance (EV - AC)', 'CV', fmtBr(evm.CV)],
    ['Schedule Variance (EV - PV)', 'SV', fmtBr(evm.SV)],
    ['Cost Performance Index (EV / AC)', 'CPI', fmtIdx(evm.CPI)],
    ['Schedule Performance Index (EV / PV)', 'SPI', fmtIdx(evm.SPI)],
    [`Estimate To Complete (Scenario ${activeScenario.number})`, 'ETC', fmtBr(evm.ETC)],
    [`Estimate At Completion (Scenario ${activeScenario.number})`, 'EAC', fmtBr(evm.EAC)],
    ['Variance At Completion (BAC - EAC)', 'VAC', fmtBr(evm.VAC)],
    ...(evm.isOriginalBudgetExhausted
      ? ([['Threshold Variance At Completion (120% Cap - EAC)', 'VAC (120%)', fmtBr(evm.thresholdVac)]] as Array<[string, string, string]>)
      : []),
    ['To-Complete Performance Index (BAC)', 'TCPI (BAC)', fmtIdx(evm.tcpiBac, 3, 'N/A (Exhausted)')],
    ...(evm.isOriginalBudgetExhausted
      ? ([['To-Complete Performance Index (120% Cap)', 'TCPI (120%)', fmtIdx(evm.tcpiThreshold, 3, 'N/A (Cap Breached)')]] as Array<[string, string, string]>)
      : []),
    ['To-Complete Performance Index (EAC)', 'TCPI (EAC)', fmtIdx(evm.tcpiEac, 3, 'N/A (Exhausted)')],
    ['', '', ''],
    ['Professional EVM Evaluation', 'Code', 'Result'],
    ['Executive Evaluation Verdict', 'VERDICT', evaluation.verdict.rating],
    ['Critical Ratio (CPI x SPI)', 'CSI', fmtIdx(evaluation.csi)],
    ['Composite Index (0.8 CPI + 0.2 SPI)', 'CI-W', fmtIdx(evaluation.weightedIndex)],
    ['Weighted Independent EAC', 'IEAC (0.8/0.2)', fmtBr(evaluation.ieacWeighted)],
    ['Standard Cost Variance % (CV / EV)', 'CV%', `${safeNum(evaluation.cvPctEv).toFixed(2)}%`],
    ['Standard Schedule Variance % (SV / PV)', 'SV%', `${safeNum(evaluation.svPctPv).toFixed(2)}%`],
    ['Spent vs. Earned Gap (% BAC)', 'AC%-EV%', `${safeNum(evaluation.burnGapPct).toFixed(2)} pts`],
    ['CPI Stability (Christensen Rule)', 'CPI-STAB', evaluation.cpiStability.label],
    ['Earned Schedule (Months)', 'ES', evaluation.es.available ? fmtIdx(evaluation.es.esMonths, 2) : 'N/A'],
    ['Actual Time (Months)', 'AT', evaluation.es.available ? fmtIdx(evaluation.es.atMonths, 2) : 'N/A'],
    ['Schedule Variance Time (Months)', 'SV(t)', evaluation.es.available ? fmtIdx(evaluation.es.svtMonths, 2) : 'N/A'],
    ['Time-Based SPI', 'SPI(t)', fmtIdx(evaluation.es.spit, 3)],
    ['Forecast Total Duration (Months)', 'IEAC(t)', fmtIdx(evaluation.es.ieacTimeMonths, 2)],
    ['To-Complete Schedule Index (Orig.)', 'TSPI', fmtIdx(evaluation.es.tspiOriginal, 3)],
    ['', '', ''],
    ['EAC Scenario Comparison', 'Formula', 'EAC (ETB)'],
    ...evm.eacScenarios.map(s => [`${s.number}. ${s.title}`, s.formula, fmtBr(s.eac)] as [string, string, string]),
    ['', '', ''],
    ['Audit Diagnostics', 'Status', 'Finding'],
    ...evaluation.diagnostics.map(d => [d.title, d.severity.toUpperCase(), d.finding] as [string, string, string]),
    ['', '', ''],
    ['Recommended Actions', 'Priority', 'Action'],
    ...evaluation.actions.map(a => [a.area, a.priority, a.action] as [string, string, string]),
  ];

  const csv = '\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\n');
  triggerDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `EVM_Summary_${safeFileSlug(project)}.csv`
  );
}

interface XlsCell {
  value: string | number;
  type?: 'String' | 'Number';
  style?: string;
}

function buildWorksheet(
  name: string,
  colWidths: number[],
  rows: XlsCell[][]
): string {
  const colsXml = colWidths
    .map(w => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`)
    .join('');
  const rowsXml = rows
    .map(cells => {
      const cellsXml = cells
        .map(cell => {
          const isNum = cell.type === 'Number' && typeof cell.value === 'number' && Number.isFinite(cell.value);
          const styleAttr = cell.style ? ` ss:StyleID="${cell.style}"` : '';
          return `<Cell${styleAttr}><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEsc(cell.value)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cellsXml}</Row>`;
    })
    .join('\n');
  return `<Worksheet ss:Name="${xmlEsc(name.slice(0, 31))}"><Table>${colsXml}${rowsXml}</Table></Worksheet>`;
}

export function exportEvmExcel(ctx: EvmExportContext): void {
  const { project, evm, evaluation, revisedBudget, activeScenario } = ctx;
  const reportDate = formatDateLabel();

  const summaryRows: XlsCell[][] = [
    [{ value: 'EARNED VALUE MANAGEMENT — EXECUTIVE MONTHLY SUMMARY', style: 'title' }],
    [
      { value: 'Project', style: 'label' },
      { value: project.name || project.id || '' },
      { value: 'Report Date', style: 'label' },
      { value: reportDate },
    ],
    [
      { value: 'Contractor', style: 'label' },
      { value: project.contractor || 'N/A' },
      { value: 'Active Forecast', style: 'label' },
      { value: `Scenario ${activeScenario.number}: ${activeScenario.title}` },
    ],
    [],
    [
      { value: 'Metric', style: 'header' },
      { value: 'Code', style: 'header' },
      { value: 'Value', style: 'header' },
      { value: 'Unit / Note', style: 'header' },
    ],
    [{ value: 'Executive Verdict', style: 'label' }, { value: 'VERDICT' }, { value: evaluation.verdict.rating, style: 'bold' }, { value: evaluation.verdict.headline }],
    [{ value: 'Budget (Revised Contract Amount)' }, { value: 'REV-BAC' }, { value: safeNum(revisedBudget), type: 'Number', style: 'currency' }, { value: 'ETB' }],
    [{ value: 'Planned Value (Original Budget)' }, { value: 'BAC' }, { value: safeNum(evm.BAC), type: 'Number', style: 'currency' }, { value: 'ETB' }],
    ...(evm.isOriginalBudgetExhausted
      ? ([
          [{ value: 'Budget Threshold (120% Ceiling)' }, { value: 'CAP' }, { value: safeNum(evm.budgetThreshold), type: 'Number', style: 'currency' }, { value: '1.20 x Original Budget' }],
          [{ value: 'Remaining Ceiling Funds' }, { value: 'REM' }, { value: safeNum(evm.remainingFundsThreshold), type: 'Number', style: 'currency' }, { value: 'CAP - AC' }],
        ] as XlsCell[][])
      : []),
    [{ value: 'Planned Value to Date' }, { value: 'PV' }, { value: safeNum(evm.PV), type: 'Number', style: 'currency' }, { value: `${safeNum(evm.plannedPct).toFixed(1)}% of BAC` }],
    [{ value: 'Earned Value' }, { value: 'EV' }, { value: safeNum(evm.EV), type: 'Number', style: 'currency' }, { value: `${safeNum(evm.actualPct).toFixed(1)}% complete` }],
    [{ value: 'Actual Cost (IPC + 15% VAT)' }, { value: 'AC' }, { value: safeNum(evm.AC), type: 'Number', style: 'currency' }, { value: `${safeNum(evaluation.pctSpent).toFixed(1)}% of BAC spent` }],
    [{ value: 'Cost Variance (EV - AC)' }, { value: 'CV' }, { value: safeNum(evm.CV), type: 'Number', style: 'currency' }, { value: `CV% = ${safeNum(evaluation.cvPctEv).toFixed(2)}% of EV` }],
    [{ value: 'Schedule Variance (EV - PV)' }, { value: 'SV' }, { value: safeNum(evm.SV), type: 'Number', style: 'currency' }, { value: `SV% = ${safeNum(evaluation.svPctPv).toFixed(2)}% of PV` }],
    [{ value: 'Cost Performance Index' }, { value: 'CPI' }, { value: safeNum(evm.CPI), type: 'Number', style: 'index' }, { value: evm.CPI >= 1 ? 'Under budget' : 'Over budget' }],
    [{ value: 'Schedule Performance Index' }, { value: 'SPI' }, { value: safeNum(evm.SPI), type: 'Number', style: 'index' }, { value: evm.SPI >= 1 ? 'On/ahead of schedule' : 'Behind schedule' }],
    [{ value: 'Critical Ratio (CPI x SPI)' }, { value: 'CSI' }, { value: safeNum(evaluation.csi), type: 'Number', style: 'index' }, { value: evaluation.csiLabel }],
    [{ value: 'Estimate To Complete (Active)' }, { value: 'ETC' }, { value: safeNum(evm.ETC), type: 'Number', style: 'currency' }, { value: `Scenario ${activeScenario.number}` }],
    [{ value: 'Estimate At Completion (Active)' }, { value: 'EAC' }, { value: safeNum(evm.EAC), type: 'Number', style: 'currency' }, { value: activeScenario.formula }],
    [{ value: 'Variance At Completion (BAC - EAC)' }, { value: 'VAC' }, { value: safeNum(evm.VAC), type: 'Number', style: 'currency' }, { value: evm.VAC >= 0 ? 'Projected saving' : 'Projected overrun' }],
    [{ value: 'Weighted Independent EAC (0.8/0.2)' }, { value: 'IEAC' }, { value: safeNum(evaluation.ieacWeighted), type: 'Number', style: 'currency' }, { value: `Composite index ${fmtIdx(evaluation.weightedIndex)}` }],
    [{ value: 'Spent vs. Earned Gap' }, { value: 'AC%-EV%' }, { value: safeNum(evaluation.burnGapPct), type: 'Number', style: 'index' }, { value: 'percentage points' }],
    [{ value: 'CPI Stability (Christensen Rule)' }, { value: 'CPI-STAB' }, { value: evaluation.cpiStability.label }, { value: evaluation.cpiStability.expectedDriftBand }],
  ];

  const scenarioRows: XlsCell[][] = [
    [{ value: 'EAC FORECAST SCENARIOS COMPARISON', style: 'title' }],
    [],
    [
      { value: 'Scenario', style: 'header' },
      { value: 'Formula', style: 'header' },
      { value: 'ETC (ETB)', style: 'header' },
      { value: 'EAC (ETB)', style: 'header' },
      { value: 'VAC vs BAC (ETB)', style: 'header' },
      { value: 'TCPI (EAC)', style: 'header' },
      { value: 'Active', style: 'header' },
    ],
    ...evm.eacScenarios.map(s => [
      { value: `${s.number}. ${s.title}`, style: s.id === activeScenario.id ? 'bold' : undefined },
      { value: s.formula },
      { value: safeNum(s.etc), type: 'Number' as const, style: 'currency' },
      { value: safeNum(s.eac), type: 'Number' as const, style: 'currency' },
      { value: safeNum(s.vac), type: 'Number' as const, style: 'currency' },
      { value: s.tcpiEac !== null ? safeNum(s.tcpiEac) : 'N/A', type: s.tcpiEac !== null ? ('Number' as const) : ('String' as const), style: s.tcpiEac !== null ? 'index' : undefined },
      { value: s.id === activeScenario.id ? 'YES' : '' },
    ]),
    [],
    [
      { value: 'Weighted IEAC (0.8 CPI + 0.2 SPI)', style: 'bold' },
      { value: 'AC + (BAC - EV) / (0.8CPI + 0.2SPI)' },
      { value: safeNum(evaluation.ieacWeighted - evm.AC), type: 'Number', style: 'currency' },
      { value: safeNum(evaluation.ieacWeighted), type: 'Number', style: 'currency' },
      { value: safeNum(evm.BAC - evaluation.ieacWeighted), type: 'Number', style: 'currency' },
      { value: '' },
      { value: 'Benchmark' },
    ],
  ];

  const esRows: XlsCell[][] = [
    [{ value: 'EARNED SCHEDULE & TCPI ANALYSIS', style: 'title' }],
    [],
    [
      { value: 'Indicator', style: 'header' },
      { value: 'Code', style: 'header' },
      { value: 'Value', style: 'header' },
      { value: 'Interpretation', style: 'header' },
    ],
    [{ value: 'Earned Schedule Available' }, { value: 'ES-STAT' }, { value: evaluation.es.available ? 'Yes' : 'No' }, { value: evaluation.es.reason || 'Derived from monthly PV curve' }],
    [{ value: 'Original Planned Duration (Months)' }, { value: 'PD' }, { value: evaluation.es.available ? safeNum(evaluation.es.pdMonths) : 'N/A', type: evaluation.es.available ? 'Number' : 'String', style: evaluation.es.available ? 'index' : undefined }, { value: evaluation.es.originalFinishDate || '' }],
    [{ value: 'Revised Duration (Months)' }, { value: 'PD-REV' }, { value: evaluation.es.available ? safeNum(evaluation.es.revisedDurationMonths) : 'N/A', type: evaluation.es.available ? 'Number' : 'String', style: evaluation.es.available ? 'index' : undefined }, { value: evaluation.es.revisedFinishDate || '' }],
    [{ value: 'Actual Time Elapsed (Months)' }, { value: 'AT' }, { value: evaluation.es.available ? safeNum(evaluation.es.atMonths) : 'N/A', type: evaluation.es.available ? 'Number' : 'String', style: evaluation.es.available ? 'index' : undefined }, { value: evaluation.es.atLabel }],
    [{ value: 'Earned Schedule (Months)' }, { value: 'ES' }, { value: evaluation.es.available ? safeNum(evaluation.es.esMonths) : 'N/A', type: evaluation.es.available ? 'Number' : 'String', style: evaluation.es.available ? 'index' : undefined }, { value: evaluation.es.esLabel }],
    [{ value: 'Schedule Variance Time (Months)' }, { value: 'SV(t)' }, { value: evaluation.es.available ? safeNum(evaluation.es.svtMonths) : 'N/A', type: evaluation.es.available ? 'Number' : 'String', style: evaluation.es.available ? 'index' : undefined }, { value: 'ES - AT (negative = behind)' }],
    [{ value: 'Time-Based SPI' }, { value: 'SPI(t)' }, { value: evaluation.es.spit !== null ? safeNum(evaluation.es.spit) : 'N/A', type: evaluation.es.spit !== null ? 'Number' : 'String', style: evaluation.es.spit !== null ? 'index' : undefined }, { value: evaluation.es.isSpiConverging ? 'Classic SPI converging near end' : 'ES / AT' }],
    [{ value: 'Forecast Total Duration (Months)' }, { value: 'IEAC(t)' }, { value: evaluation.es.ieacTimeMonths !== null ? safeNum(evaluation.es.ieacTimeMonths) : 'N/A', type: evaluation.es.ieacTimeMonths !== null ? 'Number' : 'String', style: evaluation.es.ieacTimeMonths !== null ? 'index' : undefined }, { value: evaluation.es.forecastFinishDate || '' }],
    [{ value: 'To-Complete Schedule Index (Orig.)' }, { value: 'TSPI' }, { value: evaluation.es.tspiOriginal !== null ? safeNum(evaluation.es.tspiOriginal) : 'Past Due', type: evaluation.es.tspiOriginal !== null ? 'Number' : 'String', style: evaluation.es.tspiOriginal !== null ? 'index' : undefined }, { value: '(PD - ES) / (PD - AT)' }],
    [],
    [{ value: 'TCPI (Original Budget BAC)' }, { value: 'TCPI-BAC' }, { value: evm.tcpiBac !== null ? safeNum(evm.tcpiBac) : 'Exhausted', type: evm.tcpiBac !== null ? 'Number' : 'String', style: evm.tcpiBac !== null ? 'index' : undefined }, { value: evaluation.tcpiRealism.bacVerdict }],
    [{ value: 'TCPI (120% Ceiling)' }, { value: 'TCPI-120%' }, { value: evm.tcpiThreshold !== null ? safeNum(evm.tcpiThreshold) : 'Breached', type: evm.tcpiThreshold !== null ? 'Number' : 'String', style: evm.tcpiThreshold !== null ? 'index' : undefined }, { value: evaluation.tcpiRealism.thresholdVerdict }],
    [{ value: 'TCPI (Active Forecast EAC)' }, { value: 'TCPI-EAC' }, { value: evm.tcpiEac !== null ? safeNum(evm.tcpiEac) : 'Exhausted', type: evm.tcpiEac !== null ? 'Number' : 'String', style: evm.tcpiEac !== null ? 'index' : undefined }, { value: '(BAC - EV) / (EAC - AC)' }],
  ];

  const actionRows: XlsCell[][] = [
    [{ value: 'AUDIT DIAGNOSTICS & CORRECTIVE ACTIONS', style: 'title' }],
    [],
    [
      { value: 'Code', style: 'header' },
      { value: 'Diagnostic', style: 'header' },
      { value: 'Status', style: 'header' },
      { value: 'Finding', style: 'header' },
      { value: 'Basis', style: 'header' },
    ],
    ...evaluation.diagnostics.map(d => [
      { value: d.code },
      { value: d.title, style: 'bold' },
      { value: d.severity.toUpperCase() },
      { value: d.finding },
      { value: d.basis },
    ]),
    [],
    [
      { value: 'Priority', style: 'header' },
      { value: 'Area', style: 'header' },
      { value: 'Owner', style: 'header' },
      { value: 'Corrective Action', style: 'header' },
      { value: 'Trigger', style: 'header' },
    ],
    ...evaluation.actions.map(a => [
      { value: a.priority, style: 'bold' },
      { value: a.area },
      { value: a.owner },
      { value: a.action },
      { value: a.trigger },
    ]),
  ];

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10"/></Style>
  <Style ss:ID="title"><Font ss:FontName="Calibri" ss:Size="13" ss:Bold="1" ss:Color="#0F172A"/></Style>
  <Style ss:ID="bold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/></Style>
  <Style ss:ID="label"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#334155"/></Style>
  <Style ss:ID="header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="currency"><NumberFormat ss:Format="#,##0.00"/></Style>
  <Style ss:ID="index"><NumberFormat ss:Format="0.000"/></Style>
 </Styles>
 ${buildWorksheet('Executive Summary', [240, 95, 160, 260], summaryRows)}
 ${buildWorksheet('Forecast Scenarios', [200, 195, 130, 130, 130, 95, 80], scenarioRows)}
 ${buildWorksheet('Earned Schedule & TCPI', [220, 90, 120, 320], esRows)}
 ${buildWorksheet('Audit & Actions', [90, 185, 110, 320, 210], actionRows)}
</Workbook>`;

  triggerDownload(
    new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
    `EVM_Executive_Report_${safeFileSlug(project)}.xls`
  );
}

export async function exportEvmPdf(ctx: EvmExportContext): Promise<void> {
  const { project, evm, evaluation, revisedBudget, activeScenario } = ctx;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 44) {
      doc.addPage();
      y = 38;
    }
  };

  // Top Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Earned Value Management — Executive Summary', margin, 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const projectLine = doc.splitTextToSize(project.name || project.id || 'Road Project', contentW - 150);
  doc.text(projectLine[0] || '', margin, 47);
  doc.text(
    `Contractor: ${project.contractor || 'N/A'}   |   Report Date: ${formatDateLabel()}`,
    margin,
    61
  );

  // Verdict badge (top right)
  const toneRgb: Record<string, [number, number, number]> = {
    good: [5, 150, 105],
    watch: [217, 119, 6],
    risk: [234, 88, 12],
    critical: [220, 38, 38],
  };
  const [vr, vg, vb] = toneRgb[evaluation.verdict.tone] || [71, 85, 105];
  doc.setFillColor(vr, vg, vb);
  doc.roundedRect(pageW - margin - 132, 20, 132, 26, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(evaluation.verdict.rating.toUpperCase(), pageW - margin - 66, 36.5, { align: 'center' });

  y = 92;

  // Baseline Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, 44, 4, 4, 'FD');
  const baseCols = [
    { label: 'Budget (Revised Contract)', value: fmtBr(revisedBudget) },
    { label: 'Planned Value (Orig. Budget)', value: fmtBr(evm.BAC) },
    { label: 'Actual Progress vs Plan', value: `${safeNum(evm.actualPct).toFixed(1)}% vs ${safeNum(evm.plannedPct).toFixed(1)}%` },
    { label: 'Active Forecast', value: `Scenario ${activeScenario.number}` },
  ];
  const baseColW = contentW / baseCols.length;
  baseCols.forEach((col, i) => {
    const cx = margin + i * baseColW + 10;
    if (i > 0) doc.line(margin + i * baseColW, y + 6, margin + i * baseColW, y + 38);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(col.label, cx, y + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(col.value, cx, y + 31);
  });

  y += 58;

  // 4-Metric KPI Strip
  const kpis = [
    { label: 'Cost Efficiency (CPI)', value: fmtIdx(evm.CPI), sub: evm.CPI >= 1 ? 'Under Budget' : 'Over Budget', rgb: evm.CPI >= 1 ? [5, 150, 105] : evm.CPI >= 0.9 ? [217, 119, 6] : [220, 38, 38] },
    { label: 'Schedule Efficiency (SPI)', value: fmtIdx(evm.SPI), sub: evm.SPI >= 1 ? 'On Schedule' : 'Behind Schedule', rgb: evm.SPI >= 1 ? [5, 150, 105] : evm.SPI >= 0.9 ? [217, 119, 6] : [220, 38, 38] },
    { label: 'Critical Ratio (CSI)', value: fmtIdx(evaluation.csi), sub: evaluation.csiLabel, rgb: evaluation.csi >= 1 ? [5, 150, 105] : evaluation.csi >= 0.85 ? [217, 119, 6] : [220, 38, 38] },
    { label: 'Forecast Final (EAC)', value: fmtBr(evm.EAC), sub: `${evm.VAC >= 0 ? 'Save ' : 'Overrun '}${fmtBr(Math.abs(evm.VAC))}`, rgb: evm.VAC >= 0 ? [5, 150, 105] : [220, 38, 38] },
  ];
  const gap = 8;
  const kpiW = (contentW - gap * 3) / 4;
  kpis.forEach((k, i) => {
    const kx = margin + i * (kpiW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(kx, y, kpiW, 56, 4, 4, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, kx + 9, y + 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(i === 3 ? 10.5 : 14);
    doc.setTextColor(k.rgb[0], k.rgb[1], k.rgb[2]);
    doc.text(k.value, kx + 9, y + 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(k.sub, kpiW - 18)[0] || '', kx + 9, y + 48);
  });

  y += 72;

  const drawSectionTitle = (title: string) => {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y + 4, pageW - margin, y + 4);
    y += 14;
  };

  const drawTable = (headers: string[], colWidths: number[], rows: string[][]) => {
    const headerH = 18;
    ensureSpace(headerH + 20);
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, contentW, headerH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    let hx = margin;
    headers.forEach((h, i) => {
      doc.text(h, hx + 6, y + 12);
      hx += colWidths[i];
    });
    y += headerH;

    rows.forEach((row, rIdx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      const wrapped = row.map((cell, i) => doc.splitTextToSize(cell || '', colWidths[i] - 12));
      const maxLines = Math.max(1, ...wrapped.map(lines => lines.length));
      const rowH = Math.max(16, maxLines * 9.5 + 7);
      ensureSpace(rowH);
      doc.setFillColor(rIdx % 2 === 0 ? 248 : 255, rIdx % 2 === 0 ? 250 : 255, rIdx % 2 === 0 ? 252 : 255);
      doc.rect(margin, y, contentW, rowH, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentW, rowH, 'S');
      doc.setTextColor(30, 41, 59);
      let cx = margin;
      wrapped.forEach((lines, i) => {
        if (i === 0) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        lines.forEach((ln: string, li: number) => {
          doc.text(ln, cx + 6, y + 11 + li * 9.5);
        });
        cx += colWidths[i];
      });
      y += rowH;
    });
    y += 12;
  };

  // Core EVM Metrics Table
  drawSectionTitle('1. Core Value, Variance & Efficiency Summary');
  drawTable(
    ['Metric', 'Code', 'Value', 'Meaning'],
    [155, 62, 130, contentW - 347],
    [
      ['Planned Value to Date', 'PV', fmtBr(evm.PV), `${safeNum(evm.plannedPct).toFixed(1)}% of Original Budget (BAC)`],
      ['Earned Value', 'EV', fmtBr(evm.EV), `${safeNum(evm.actualPct).toFixed(1)}% physical progress completed`],
      ['Actual Cost (IPC + 15% VAT)', 'AC', fmtBr(evm.AC), `${safeNum(evaluation.pctSpent).toFixed(1)}% of BAC spent`],
      ['Cost Variance', 'CV', fmtBr(evm.CV), `${safeNum(evaluation.cvPctEv).toFixed(1)}% of EV (${evm.CV >= 0 ? 'under budget' : 'over budget'})`],
      ['Schedule Variance', 'SV', fmtBr(evm.SV), `${safeNum(evaluation.svPctPv).toFixed(1)}% of PV (${evm.SV >= 0 ? 'ahead' : 'behind'})`],
      ['Estimate To Complete', 'ETC', fmtBr(evm.ETC), `Remaining cost under Scenario ${activeScenario.number}`],
      ['TCPI (Original Budget)', 'TCPI', fmtIdx(evm.tcpiBac, 3, 'Exhausted'), evaluation.tcpiRealism.bacVerdict],
      ...(evm.isOriginalBudgetExhausted
        ? [['TCPI (120% Ceiling)', 'TCPI-120%', fmtIdx(evm.tcpiThreshold, 3, 'Breached'), evaluation.tcpiRealism.thresholdVerdict]]
        : []),
    ]
  );

  // Forecast Scenarios Table
  drawSectionTitle('2. Forecast Scenarios (EAC) & Weighted Independent Estimate');
  drawTable(
    ['Scenario', 'Formula', 'EAC (ETB)', 'VAC vs BAC'],
    [155, 135, 120, contentW - 410],
    [
      ...evm.eacScenarios.map(s => [
        `${s.number}. ${s.title}${s.id === activeScenario.id ? ' *' : ''}`,
        s.formula,
        fmtBr(s.eac),
        fmtBr(s.vac),
      ]),
      ['Weighted IEAC (0.8 / 0.2)', '0.8 CPI + 0.2 SPI', fmtBr(evaluation.ieacWeighted), fmtBr(evm.BAC - evaluation.ieacWeighted)],
    ]
  );

  // Earned Schedule Table
  if (evaluation.es.available) {
    drawSectionTitle('3. Earned Schedule & Time Forecast (Walt Lipke)');
    drawTable(
      ['Indicator', 'Code', 'Value', 'Details'],
      [155, 62, 100, contentW - 317],
      [
        ['Earned Schedule / Actual Time', 'ES / AT', `${fmtIdx(evaluation.es.esMonths, 1)} / ${fmtIdx(evaluation.es.atMonths, 1)} mo`, `Original Duration: ${fmtIdx(evaluation.es.pdMonths, 1)} mo`],
        ['Schedule Variance (Time)', 'SV(t)', `${evaluation.es.svtMonths >= 0 ? '+' : ''}${fmtIdx(evaluation.es.svtMonths, 1)} mo`, evaluation.es.svtMonths >= 0 ? 'Ahead of baseline' : 'Behind baseline'],
        ['Time-Based SPI', 'SPI(t)', fmtIdx(evaluation.es.spit, 3), evaluation.es.isSpiConverging ? 'Classic SPI converging near finish' : 'Time efficiency vs baseline curve'],
        ['Forecast Total Duration', 'IEAC(t)', evaluation.es.ieacTimeMonths !== null ? `${fmtIdx(evaluation.es.ieacTimeMonths, 1)} mo` : 'N/A', evaluation.es.forecastFinishDate ? `Est. Finish: ${evaluation.es.forecastFinishDate}` : ''],
        ['To-Complete Schedule Index', 'TSPI', fmtIdx(evaluation.es.tspiOriginal, 3, 'Past Due'), 'Pace required to hit original finish date'],
      ]
    );
  }

  // Audit Diagnostics
  if (evaluation.diagnostics.length > 0) {
    drawSectionTitle(evaluation.es.available ? '4. Key Audit Diagnostics' : '3. Key Audit Diagnostics');
    drawTable(
      ['Diagnostic', 'Status', 'Finding'],
      [145, 60, contentW - 205],
      evaluation.diagnostics.map(d => [d.title, d.severity.toUpperCase(), d.finding])
    );
  }

  // Recommended Actions
  if (evaluation.actions.length > 0) {
    const num = evaluation.es.available ? 5 : 4;
    drawSectionTitle(`${num}. Prioritized Corrective Actions`);
    drawTable(
      ['Priority', 'Area', 'Action', 'Owner'],
      [68, 70, contentW - 228, 90],
      evaluation.actions.map(a => [a.priority, a.area, a.action, a.owner])
    );
  }

  // Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 28, pageW - margin, pageH - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Executive EVM Monthly Summary · * denotes active forecast scenario', margin, pageH - 16);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 16, { align: 'right' });
  }

  doc.save(`EVM_Executive_Report_${safeFileSlug(project)}.pdf`);
}
