import { Project, SupervisionConsultantInfo, ConsultantSubmittalKpi } from '../types';
import { checkSubmittalDelay } from '../components/ConsultantPerformanceKpiWidget';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeCsvCell(value: string | number | undefined): string {
  return `"${String(value ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
}

export interface ExportRfiOptions {
  format: 'csv' | 'excel';
  project: Project;
  consultant: SupervisionConsultantInfo;
  records: ConsultantSubmittalKpi[];
  totalCount: number;
  targetOverrides: Record<string, number>;
  activeFiltersLabel: string;
}

export function exportRfiRegister({
  format,
  project,
  consultant,
  records,
  totalCount,
  targetOverrides,
  activeFiltersLabel
}: ExportRfiOptions): void {
  const exportDate = new Date().toISOString().split('T')[0];
  const projectTitle = project.name || 'Highway Project';
  const consultantName = consultant.firmName || 'Supervision Consultant';
  const contractorName = project.contractor || 'Main Contractor';

  if (format === 'excel') {
    const tableRowsHtml = records
      .map((r, idx) => {
        const target = r.targetDays || targetOverrides['RFI'] || 7;
        const delayInfo = checkSubmittalDelay(r, target);
        const slaStatus = delayInfo.isDelayed
          ? 'Delayed (> SLA)'
          : delayInfo.isResolved
          ? 'Resolved On-Time'
          : 'Within SLA';
        const curStatus = r.rfiStatus || r.status;
        const pdfCount = r.attachments?.length || r.attachmentsCount || 0;
        const msgCount = r.correspondenceThread?.length || 0;

        return `
          <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: monospace; font-weight: bold;">${escapeHtml(r.submittalNo || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.discipline || 'General')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: 600;">${escapeHtml(r.title || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.stationKm || '-')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.drawingRef || '-')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.specificationRef || '-')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.contractorInquiry || '').replace(/\n/g, '<br/>')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHtml(r.submittedDate || '-')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; color: #047857; font-weight: 500;">${escapeHtml(r.consultantResponse || 'Pending directive').replace(/\n/g, '<br/>')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px;">${escapeHtml(r.consultantResponder || r.assignedEngineer || '-')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHtml(r.respondedDate || 'Pending')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold;">${delayInfo.elapsedDays !== undefined ? delayInfo.elapsedDays : '-'}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${target}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: ${delayInfo.isDelayed ? '#dc2626' : '#16a34a'};">${slaStatus}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold;">${escapeHtml(curStatus)}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHtml(r.priority || '')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHtml(r.costImpact || 'None')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${escapeHtml(r.scheduleImpact || 'None')}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${pdfCount}</td>
            <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${msgCount}</td>
          </tr>
        `;
      })
      .join('');

    const excelHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="content-type" content="application/vnd.ms-excel; charset=UTF-8"/>
        <!--[if gte mso 9]>
        <xml>
          <x:ExcelWorkbook>
            <x:ExcelWorksheets>
              <x:ExcelWorksheet>
                <x:Name>RFI Register</x:Name>
                <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
              </x:ExcelWorksheet>
            </x:ExcelWorksheets>
          </x:ExcelWorkbook>
        </xml>
        <![endif]-->
      </head>
      <body style="font-family: Arial, sans-serif; font-size: 11px;">
        <h2 style="color: #1e3a8a; margin-bottom: 4px;">ETHIOPIAN ROADS ADMINISTRATION (ERA)</h2>
        <h3 style="color: #0f172a; margin-top: 0; margin-bottom: 8px;">REQUEST FOR INFORMATION (RFI) &amp; DESIGN CLARIFICATION LOG</h3>
        <table style="margin-bottom: 12px; font-size: 11px;">
          <tr><td><strong>Project:</strong></td><td>${escapeHtml(projectTitle)}</td><td><strong>Export Date:</strong></td><td>${exportDate}</td></tr>
          <tr><td><strong>Supervision Consultant:</strong></td><td>${escapeHtml(consultantName)}</td><td><strong>Filtered Records:</strong></td><td>${records.length} of ${totalCount}</td></tr>
          <tr><td><strong>Contractor:</strong></td><td>${escapeHtml(contractorName)}</td><td><strong>Active Filters:</strong></td><td>${escapeHtml(activeFiltersLabel)}</td></tr>
        </table>
        <table style="border-collapse: collapse; width: 100%; font-size: 11px;">
          <thead>
            <tr style="background-color: #1e3a8a; color: #ffffff; text-align: left;">
              <th style="border: 1px solid #cbd5e1; padding: 8px;">RFI No</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Discipline</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Subject / Title</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Station / Location</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Drawing Ref</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Specification Ref</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Contractor Technical Inquiry</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Submitted Date</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Consultant Directive / Decision</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px;">Consultant Responder</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Responded Date</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Turnaround (Days)</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Target SLA (Days)</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">SLA Compliance</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Current Status</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Priority</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Cost Impact</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Schedule Impact</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">PDFs</th>
              <th style="border: 1px solid #cbd5e1; padding: 8px; text-align: center;">Thread Messages</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([excelHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `RFI_Filtered_Log_${project.id || 'export'}_${exportDate}.xls`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const headers = [
    'RFI No',
    'Discipline',
    'Subject / Title',
    'Station / Chainage Location',
    'Drawing Ref',
    'Specification Ref',
    'Contractor Technical Inquiry',
    'Submitted Date',
    'Consultant Directive / Decision',
    'Consultant Responder',
    'Responded Date',
    'SLA Turnaround (Days)',
    'Target SLA (Days)',
    'SLA Compliance',
    'Current Status',
    'Priority',
    'Cost Impact',
    'Schedule Impact',
    'PDF Attachments Count',
    'Correspondence Messages Count'
  ];

  const rows = records.map(r => {
    const target = r.targetDays || targetOverrides['RFI'] || 7;
    const delayInfo = checkSubmittalDelay(r, target);
    const slaStatus = delayInfo.isDelayed
      ? 'Delayed (> SLA)'
      : delayInfo.isResolved
      ? 'Resolved On-Time'
      : 'Within SLA';

    return [
      escapeCsvCell(r.submittalNo),
      escapeCsvCell(r.discipline || 'General'),
      escapeCsvCell(r.title),
      escapeCsvCell(r.stationKm),
      escapeCsvCell(r.drawingRef),
      escapeCsvCell(r.specificationRef),
      escapeCsvCell(r.contractorInquiry),
      escapeCsvCell(r.submittedDate),
      escapeCsvCell(r.consultantResponse),
      escapeCsvCell(r.consultantResponder || r.assignedEngineer),
      escapeCsvCell(r.respondedDate),
      delayInfo.elapsedDays !== undefined ? delayInfo.elapsedDays : '',
      target,
      escapeCsvCell(slaStatus),
      escapeCsvCell(r.rfiStatus || r.status),
      escapeCsvCell(r.priority),
      escapeCsvCell(r.costImpact || 'None'),
      escapeCsvCell(r.scheduleImpact || 'None'),
      r.attachments?.length || r.attachmentsCount || 0,
      r.correspondenceThread?.length || 0
    ];
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `RFI_Filtered_Log_${project.id || 'export'}_${exportDate}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
