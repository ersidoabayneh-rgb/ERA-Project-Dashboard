import { jsPDF } from 'jspdf';
import {
  drawStandardDocumentHeader,
  STRICT_1_INCH_MARGIN,
  drawDocumentWatermark,
  safeSplitText
} from './pdfReportEngine';
import { formatPdfDate } from './dateUtils';
import { isRfiRecord } from './submittalHelpers';
import { Project, SupervisionConsultantInfo, ConsultantSubmittalKpi } from '../types';

export interface ExportSubmittalsPdfOptions {
  project: Project;
  consultant: SupervisionConsultantInfo;
  records: ConsultantSubmittalKpi[];
  isRfiTab: boolean;
  isSelectionExport: boolean;
  watermark: 'NONE' | 'DRAFT' | 'CONFIDENTIAL';
}

export function exportSubmittalsPdf({
  project,
  consultant,
  records,
  isRfiTab,
  isSelectionExport,
  watermark
}: ExportSubmittalsPdfOptions): void {
  const recordsToExport = [...records].sort((a, b) => {
    const timeA = a.submittedDate ? new Date(a.submittedDate).getTime() : 0;
    const timeB = b.submittedDate ? new Date(b.submittedDate).getTime() : 0;
    if (timeA !== timeB) return timeA - timeB;
    return (a.submittalNo || '').localeCompare(b.submittalNo || '', undefined, {
      numeric: true
    });
  });

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = STRICT_1_INCH_MARGIN;
  const contentWidth = pageWidth - margin * 2;
  let curY = margin + 14;
  let pageCount = 0;

  const drawSignatureBlocksOnPage = () => {
    const sigBoxY = pageHeight - margin - 56;
    const sigBoxH = 38;

    doc.setFillColor(250, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.roundedRect(margin + 2, sigBoxY, contentWidth - 4, sigBoxH, 2, 2, 'DF');

    const personnelList = project.supervisionConsultant?.personnel || [];
    const findPerson = (keywords: string[]) => {
      const match = personnelList.find(p => {
        const pos = (p.position || '').toLowerCase();
        return keywords.some(k => pos.includes(k.toLowerCase()));
      });
      return match?.name || '';
    };

    const sigRoles = [
      { title: 'SENIOR SURVEYER', defaultName: findPerson(['surveyer', 'surveyor']) },
      { title: 'QUANTITY SURVEYOR', defaultName: findPerson(['quantity', 'qs']) },
      { title: 'MATERIAL ENGINEER', defaultName: findPerson(['material', 'laboratory']) },
      {
        title: 'ASSISSTANCE RESIDENT ENGINEER',
        defaultName: findPerson(['assistant resident', 'are'])
      },
      {
        title: 'RESIDENT ENGINEER',
        defaultName:
          consultant.residentEngineerName || findPerson(['resident engineer', 'team leader']) || ''
      }
    ];

    const colW = (contentWidth - 4) / 5;

    sigRoles.forEach((role, idx) => {
      const rx = margin + 2 + idx * colW;

      if (idx > 0) {
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.5);
        doc.line(rx, sigBoxY, rx, sigBoxY + sigBoxH);
      }

      doc.setFillColor(241, 245, 249);
      doc.rect(rx + 0.5, sigBoxY + 0.5, colW - 1, 9.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(30, 41, 59);
      doc.text(role.title, rx + colW / 2, sigBoxY + 7, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.2);
      doc.setTextColor(100, 116, 139);

      doc.text('Name:', rx + 3, sigBoxY + 16.5);
      if (role.defaultName) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(role.defaultName.substring(0, 24), rx + 22, sigBoxY + 16.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.setLineDashPattern([1.5, 1.5], 0);
        doc.line(rx + 22, sigBoxY + 16.5, rx + colW - 4, sigBoxY + 16.5);
      }

      doc.text('Sign:', rx + 3, sigBoxY + 24.5);
      doc.setDrawColor(203, 213, 225);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(rx + 20, sigBoxY + 24.5, rx + colW - 4, sigBoxY + 24.5);

      doc.text('Date:', rx + 3, sigBoxY + 32.5);
      doc.line(rx + 20, sigBoxY + 32.5, rx + colW - 4, sigBoxY + 32.5);

      doc.setLineDashPattern([], 0);
    });
  };

  const drawPageDecorations = () => {
    pageCount++;

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.roundedRect(margin, margin, contentWidth, pageHeight - margin * 2, 4, 4, 'S');

    doc.setFillColor(79, 70, 229);
    doc.rect(margin + 2, margin + 1, contentWidth - 4, 3, 'F');

    if (watermark !== 'NONE') {
      drawDocumentWatermark(doc, watermark);
    }

    drawSignatureBlocksOnPage();

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 2, pageHeight - margin - 15, pageWidth - margin - 2, pageHeight - margin - 15);

    const leftFooter = `ETHIOPIAN ROADS ADMINISTRATION • TECHNICAL SUBMITTAL & RFI REGISTER • ${project.name || 'ERA PROJECT'}`;
    const splitLeftFooter = doc.splitTextToSize(leftFooter, contentWidth - 140);
    doc.text(splitLeftFooter[0] || leftFooter, margin + 6, pageHeight - margin - 6);
    doc.text(
      `OFFICIAL PROJECT DOCUMENTATION • Page ${pageCount}`,
      pageWidth - margin - 6,
      pageHeight - margin - 6,
      { align: 'right' }
    );
  };

  let drawTableHeader = () => {};

  const checkSpace = (needed: number, isTableContext: boolean = false) => {
    if (curY + needed > pageHeight - margin - 62) {
      doc.addPage();
      curY = margin + 16;
      drawPageDecorations();
      if (isTableContext) {
        drawTableHeader();
      }
    }
  };

  drawPageDecorations();

  const techCount = recordsToExport.filter(s => !isRfiRecord(s)).length;
  const rfiCountInExport = recordsToExport.filter(s => isRfiRecord(s)).length;

  let scopeText = 'ALL ACTIVE REGISTER RECORDS';
  if (isSelectionExport) {
    scopeText = isRfiTab
      ? `SELECTED RFI RECORDS (${rfiCountInExport} TOTAL)`
      : `SELECTED TECHNICAL SUBMITTALS (${techCount} TOTAL)`;
  } else if (isRfiTab) {
    scopeText = `ALL RFI CORRESPONDENCE RECORDS (${rfiCountInExport} TOTAL)`;
  } else {
    scopeText = `ALL TECHNICAL SUBMITTAL RECORDS (${techCount} TOTAL)`;
  }

  const supervisionConsultantName =
    project.supervisionConsultant?.firmName || consultant?.firmName || project.consultant || 'N/A';
  const contractorName = project.contractor || 'N/A';

  curY = drawStandardDocumentHeader(doc, {
    margin,
    curY,
    contentWidth,
    documentTitle: isRfiTab
      ? 'OFFICIAL TECHNICAL RFI CORRESPONDENCE REGISTER'
      : 'OFFICIAL TECHNICAL SUBMITTALS REGISTER',
    projectName: project.name || 'CURRENT PROJECT',
    consultantName: supervisionConsultantName,
    contractorName,
    scopeText,
    titleColor: [79, 70, 229],
    referenceNo: project.id || (isRfiTab ? 'RFI-LOG' : 'SUBMITTAL-LOG'),
    statusBadge: isSelectionExport ? 'SELECTED EXPORT' : 'REGISTER AUDIT'
  });

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, curY, contentWidth, 34, 4, 4, 'DF');

  const totalCount = recordsToExport.length;
  const closedCount = recordsToExport.filter(
    s => s.status === 'Closed' || s.status === 'Approved / Closed' || s.status === 'Approved'
  ).length;
  const pendingCount = totalCount - closedCount;
  const colWidthKpi = contentWidth / 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('EXPORTED RECORDS', margin + 12, curY + 12);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`${totalCount} Total`, margin + 12, curY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('TECH SUBMITTALS', margin + colWidthKpi + 12, curY + 12);
  doc.setFontSize(9);
  doc.setTextColor(79, 70, 229);
  doc.text(`${techCount} Records`, margin + colWidthKpi + 12, curY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('REQUESTS FOR INFO (RFIs)', margin + colWidthKpi * 2 + 12, curY + 12);
  doc.setFontSize(9);
  doc.setTextColor(147, 51, 234);
  doc.text(`${rfiCountInExport} Records`, margin + colWidthKpi * 2 + 12, curY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('RESOLVED / CLOSED', margin + colWidthKpi * 3 + 12, curY + 12);
  doc.setFontSize(9);
  doc.setTextColor(16, 185, 129);
  doc.text(`${closedCount} Records`, margin + colWidthKpi * 3 + 12, curY + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('UNDER REVIEW', margin + colWidthKpi * 4 + 12, curY + 12);
  doc.setFontSize(9);
  doc.setTextColor(245, 158, 11);
  doc.text(`${pendingCount} Records`, margin + colWidthKpi * 4 + 12, curY + 25);

  curY += 46;

  const baseTableCols = [
    { id: 'subNo', title: 'SUBMITTAL / RFI #', width: 90 },
    { id: 'category', title: 'TYPE / DISCIPLINE', width: 110 },
    { id: 'title', title: 'SUBJECT / DESCRIPTION', width: 280 },
    { id: 'submitted', title: 'SUBMITTED', width: 80 },
    { id: 'responded', title: 'RESPONDED', width: 80 },
    { id: 'status', title: 'STATUS', width: 110 }
  ];
  const totalBaseColWidth = baseTableCols.reduce((sum, c) => sum + c.width, 0);
  const tableCols = baseTableCols.map(c => ({
    ...c,
    width: (c.width / totalBaseColWidth) * contentWidth
  }));

  drawTableHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, curY, contentWidth, 18, 'F');

    let tx = margin;
    tableCols.forEach((col, cIdx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(255, 255, 255);
      const headerLines = safeSplitText(doc, col.title, col.width - 6, 6.8, true);
      headerLines.forEach((hline: string, hli: number) => {
        doc.text(hline, tx + 4, curY + 11 + hli * 7.5);
      });
      tx += col.width;
      if (cIdx < tableCols.length - 1) {
        doc.setDrawColor(51, 65, 85);
        doc.setLineWidth(0.5);
        doc.line(tx, curY, tx, curY + 18);
      }
    });

    doc.setDrawColor(15, 23, 42);
    doc.rect(margin, curY, contentWidth, 18, 'S');
    curY += 18;
  };

  drawTableHeader();

  recordsToExport.forEach((item, index) => {
    const itemIsRfi = isRfiRecord(item);
    const subNoLines = safeSplitText(doc, item.submittalNo || item.id || '-', tableCols[0].width - 8, 7, true);
    const catText = itemIsRfi
      ? item.discipline
        ? `RFI (${item.discipline})`
        : 'RFI'
      : item.type || '-';
    const catLines = safeSplitText(doc, catText, tableCols[1].width - 8, 6.5, false);
    const titleLines = safeSplitText(doc, item.title || '-', tableCols[2].width - 8, 7, true);

    const formattedSubDate = item.submittedDate ? formatPdfDate(item.submittedDate) : '-';
    const subDateLines = safeSplitText(doc, formattedSubDate, tableCols[3].width - 8, 6.5, false);

    const formattedRespDate = item.respondedDate ? formatPdfDate(item.respondedDate) : 'Awaiting';
    const respDateLines = safeSplitText(doc, formattedRespDate, tableCols[4].width - 8, 6.5, false);

    const statusLines = safeSplitText(doc, item.status || '-', tableCols[5].width - 14, 6.5, true);

    const maxLines = Math.max(
      subNoLines.length,
      catLines.length,
      titleLines.length,
      subDateLines.length,
      respDateLines.length,
      statusLines.length
    );
    const rowHeight = Math.max(22, maxLines * 8.5 + 8);

    checkSpace(rowHeight + 4, true);

    doc.setFillColor(
      index % 2 === 0 ? 248 : 255,
      index % 2 === 0 ? 250 : 255,
      index % 2 === 0 ? 252 : 255
    );
    doc.rect(margin, curY, contentWidth, rowHeight, 'F');

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(margin, curY + rowHeight, margin + contentWidth, curY + rowHeight);
    doc.line(margin, curY, margin, curY + rowHeight);
    doc.line(margin + contentWidth, curY, margin + contentWidth, curY + rowHeight);

    let divX = margin;
    tableCols.slice(0, -1).forEach(col => {
      divX += col.width;
      doc.line(divX, curY, divX, curY + rowHeight);
    });

    let rx = margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(itemIsRfi ? 147 : 15, itemIsRfi ? 51 : 23, itemIsRfi ? 234 : 42);
    subNoLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 4, curY + 10 + li * 8.5);
    });
    rx += tableCols[0].width;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    catLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 4, curY + 10 + li * 8.5);
    });
    rx += tableCols[1].width;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    titleLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 4, curY + 10 + li * 8.5);
    });
    rx += tableCols[2].width;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    subDateLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 4, curY + 10 + li * 8.5);
    });
    rx += tableCols[3].width;

    respDateLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 4, curY + 10 + li * 8.5);
    });
    rx += tableCols[4].width;

    const lowerStatus = (item.status || '').toLowerCase();
    let badgeColor = { r: 100, g: 116, b: 139 };
    let badgeBg = { r: 241, g: 245, b: 249 };
    if (lowerStatus.includes('approved') || lowerStatus.includes('closed')) {
      badgeColor = { r: 16, g: 124, b: 65 };
      badgeBg = { r: 209, g: 250, b: 229 };
    } else if (lowerStatus.includes('review')) {
      badgeColor = { r: 180, g: 83, b: 9 };
      badgeBg = { r: 254, g: 243, b: 199 };
    } else if (lowerStatus.includes('reject') || lowerStatus.includes('resubmit')) {
      badgeColor = { r: 190, g: 24, b: 74 };
      badgeBg = { r: 255, g: 228, b: 230 };
    } else if (lowerStatus.includes('overdue')) {
      badgeColor = { r: 109, g: 40, b: 217 };
      badgeBg = { r: 243, g: 232, b: 255 };
    }

    const badgeBoxH = Math.max(14, statusLines.length * 8 + 4);
    doc.setFillColor(badgeBg.r, badgeBg.g, badgeBg.b);
    doc.roundedRect(rx + 4, curY + 3, tableCols[5].width - 8, badgeBoxH, 2, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(badgeColor.r, badgeColor.g, badgeColor.b);
    statusLines.forEach((line: string, li: number) => {
      doc.text(line, rx + 7, curY + 10 + li * 8);
    });

    curY += rowHeight;
  });

  const dateSlug = new Date().toISOString().split('T')[0];
  const filename = isRfiTab
    ? isSelectionExport
      ? `ERA_Selected_RFIs_${dateSlug}.pdf`
      : `ERA_Complete_RFI_Log_${dateSlug}.pdf`
    : isSelectionExport
    ? `ERA_Selected_Technical_Submittals_${dateSlug}.pdf`
    : `ERA_Technical_Submittals_Register_${dateSlug}.pdf`;
  doc.save(filename);
}
