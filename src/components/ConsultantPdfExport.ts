import jsPDF from 'jspdf';
import { drawEraLogo } from '../lib/pdfReportEngine';
import { DEFAULT_REGISTERED_FIRMS } from '../data/defaultFirms';
import {
  Project,
  RegisteredFirm,
  SupervisionConsultantInfo,
  formatAccounting
} from '../types';

export function getRegisteredConsultantFirms(): RegisteredFirm[] {
  try {
    const saved = localStorage.getItem('era_registered_firms_v1');
    const allFirms: RegisteredFirm[] = saved ? JSON.parse(saved) : DEFAULT_REGISTERED_FIRMS;
    return allFirms.filter((f) => f.firmType === 'Consultant');
  } catch {
    return DEFAULT_REGISTERED_FIRMS.filter((f) => f.firmType === 'Consultant');
  }
}

export function getAllRegisteredFirms(): RegisteredFirm[] {
  try {
    const saved = localStorage.getItem('era_registered_firms_v1');
    return saved ? JSON.parse(saved) : DEFAULT_REGISTERED_FIRMS;
  } catch {
    return DEFAULT_REGISTERED_FIRMS;
  }
}

export function exportConsultantAuditPDF(
  project: Project,
  consultant: SupervisionConsultantInfo,
  hasUsdPayments: boolean
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12.7;
  const contentWidth = pageWidth - margin * 2;
  let pageNum = 1;

  const drawPageFrame = (currPage: number) => {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, margin, contentWidth, pageHeight - margin * 2, 2, 2, 'S');

    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 2, pageHeight - margin - 8, pageWidth - margin - 2, pageHeight - margin - 8);
    doc.text(
      `ETHIOPIAN ROADS ADMINISTRATION - SUPERVISION CONSULTANT AUDIT - ${project.name || 'Project'}`,
      margin + 2,
      pageHeight - margin - 3
    );
    doc.text(`Page ${currPage}`, pageWidth - margin - 2, pageHeight - margin - 3, { align: 'right' });
  };

  drawPageFrame(pageNum);

  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin + 2, margin + 2, contentWidth - 4, 22, 2, 2, 'F');

  drawEraLogo(doc, margin + 4, margin + 3.5, 19, {
    withContainer: true,
    containerBg: [255, 255, 255],
    containerBorder: [226, 232, 240],
    borderRadius: 2
  });

  const dsWidth = 38;
  const dsX = pageWidth - margin - dsWidth - 4;
  doc.setFillColor(30, 41, 59);
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.roundedRect(dsX, margin + 3.5, dsWidth, 19, 2, 2, 'DF');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(148, 163, 184);
  doc.text('OFFICIAL DATE STAMP', dsX + 3, margin + 7.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  const dsStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.text(dsStr, dsX + 3, margin + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5);
  doc.setTextColor(203, 213, 225);
  doc.text('STATUS: OFFICIAL DOSSIER', dsX + 3, margin + 18);

  const titleStart = margin + 26;
  const titleMaxW = dsX - titleStart - 3;
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('ETHIOPIAN ROADS ADMINISTRATION (ERA)', titleStart, margin + 8.5);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(245, 158, 11);
  const titleLines = doc.splitTextToSize('SUPERVISION CONSULTANT & STAFFING DOSSIER', titleMaxW);
  doc.text(titleLines[0], titleStart, margin + 13.5);

  doc.setFontSize(6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  const projSub = doc.splitTextToSize(
    `PROJECT: ${(project.name || 'Project').slice(0, 35)} | FIRM: ${(consultant.firmName || 'Consultant').slice(0, 25)}`,
    titleMaxW
  );
  doc.text(projSub[0], titleStart, margin + 18.5);

  let y = margin + 28;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 30, 2, 2, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(consultant.firmName || 'Supervision Consultant', margin + 4, y + 6);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Contract Ref: ${consultant.contractRefNo || 'N/A'}`, margin + 4, y + 13);
  doc.text(`Type: ${consultant.associationType || 'Joint Venture'} (${consultant.contractType || 'Time-Based'})`, margin + 4, y + 18);
  doc.text(`Commencement Date: ${consultant.commencementDate || 'N/A'}`, margin + 4, y + 23);

  doc.text(`Resident Engineer: ${consultant.residentEngineerName || 'N/A'}`, margin + 75, y + 13);
  doc.text(`Site Camp: ${consultant.siteOfficeLocation || 'N/A'}`, margin + 75, y + 18);
  doc.text(`Original Fee: ETB ${formatAccounting(consultant.originalFeeEtb || 0, '')}`, margin + 75, y + 23);

  y += 36;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`ASSIGNED SUPERVISION PERSONNEL (${(consultant.personnel || []).length} Staff Members)`, margin, y);
  y += 5;

  const personnelCols = [
    { title: '#', width: 8, align: 'center' as const },
    { title: 'Personnel Name', width: 46, align: 'left' as const },
    { title: 'Specific Position', width: 42, align: 'left' as const },
    { title: 'Date of Assignment', width: 26, align: 'left' as const },
    { title: 'Qualifications / Role', width: 38, align: 'left' as const },
    { title: 'Status', width: 24.6, align: 'center' as const }
  ];

  const drawPersonnelHeader = (curY: number) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, curY, contentWidth, 7, 'F');
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);

    let hX = margin;
    personnelCols.forEach((col) => {
      if (col.align === 'center') {
        doc.text(col.title, hX + col.width / 2, curY + 4.8, { align: 'center' });
      } else {
        doc.text(col.title, hX + 2, curY + 4.8);
      }
      hX += col.width;
    });
  };

  drawPersonnelHeader(y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  (consultant.personnel || []).forEach((p, idx) => {
    const nameLines = doc.splitTextToSize(p.name || '-', personnelCols[1].width - 3);
    const posLines = doc.splitTextToSize(p.position || '-', personnelCols[2].width - 3);
    const dateLines = doc.splitTextToSize(p.assignmentDate || '-', personnelCols[3].width - 3);
    const qualLines = doc.splitTextToSize(p.qualification || p.category || '-', personnelCols[4].width - 3);
    const statusLines = doc.splitTextToSize(p.status || 'Active', personnelCols[5].width - 3);

    const maxLines = Math.max(nameLines.length, posLines.length, dateLines.length, qualLines.length, statusLines.length, 1);
    const rowH = Math.max(5.5, maxLines * 2.8 + 2);

    if (y + rowH > pageHeight - margin - 20) {
      doc.addPage();
      pageNum++;
      drawPageFrame(pageNum);
      y = margin + 10;
      drawPersonnelHeader(y);
      y += 7;
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    }

    doc.setFontSize(6);
    doc.setTextColor(30, 41, 59);

    let rX = margin;
    doc.text(String(idx + 1), rX + personnelCols[0].width / 2, y + 3.8, { align: 'center' });
    rX += personnelCols[0].width;

    doc.setFont('helvetica', 'bold');
    nameLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    doc.setFont('helvetica', 'normal');
    rX += personnelCols[1].width;

    posLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    rX += personnelCols[2].width;

    dateLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    rX += personnelCols[3].width;

    qualLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    rX += personnelCols[4].width;

    doc.text(statusLines[0] || 'Active', rX + personnelCols[5].width / 2, y + 3.8, { align: 'center' });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowH, margin + contentWidth, y + rowH);
    doc.line(margin, y, margin, y + rowH);
    doc.line(margin + contentWidth, y, margin + contentWidth, y + rowH);

    let divX = margin;
    personnelCols.slice(0, -1).forEach((c) => {
      divX += c.width;
      doc.line(divX, y, divX, y + rowH);
    });

    y += rowH;
  });

  y += 8;
  if (y > pageHeight - margin - 35) {
    doc.addPage();
    pageNum++;
    drawPageFrame(pageNum);
    y = margin + 10;
  }

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`CONSULTANT INVOICES & FEE CERTIFICATES (${(consultant.invoices || []).length} Invoices)`, margin, y);
  y += 5;

  const invoiceCols = hasUsdPayments
    ? [
        { title: 'Invoice #', width: 24, align: 'left' as const },
        { title: 'Period', width: 26, align: 'left' as const },
        { title: 'Submission', width: 22, align: 'left' as const },
        { title: 'Gross Claim (ETB)', width: 32, align: 'right' as const },
        { title: 'Net Payable (ETB)', width: 32, align: 'right' as const },
        { title: 'USD', width: 24, align: 'right' as const },
        { title: 'Status', width: 24.6, align: 'center' as const }
      ]
    : [
        { title: 'Invoice #', width: 26, align: 'left' as const },
        { title: 'Period', width: 34, align: 'left' as const },
        { title: 'Submission', width: 26, align: 'left' as const },
        { title: 'Gross Claim (ETB)', width: 38, align: 'right' as const },
        { title: 'Net Payable (ETB)', width: 38, align: 'right' as const },
        { title: 'Status', width: 22.6, align: 'center' as const }
      ];

  const drawInvoiceHeader = (curY: number) => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, curY, contentWidth, 7, 'F');
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);

    let hX = margin;
    invoiceCols.forEach((col) => {
      if (col.align === 'right') {
        doc.text(col.title, hX + col.width - 2, curY + 4.8, { align: 'right' });
      } else if (col.align === 'center') {
        doc.text(col.title, hX + col.width / 2, curY + 4.8, { align: 'center' });
      } else {
        doc.text(col.title, hX + 2, curY + 4.8);
      }
      hX += col.width;
    });
  };

  drawInvoiceHeader(y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  (consultant.invoices || []).forEach((inv, idx) => {
    const invLines = doc.splitTextToSize(inv.invoiceNo || '-', invoiceCols[0].width - 3);
    const periodLines = doc.splitTextToSize(inv.billingPeriod || '-', invoiceCols[1].width - 3);
    const subLines = doc.splitTextToSize(inv.submissionDate || '-', invoiceCols[2].width - 3);
    const maxLines = Math.max(invLines.length, periodLines.length, subLines.length, 1);
    const rowH = Math.max(5.5, maxLines * 2.8 + 2);

    if (y + rowH > pageHeight - margin - 20) {
      doc.addPage();
      pageNum++;
      drawPageFrame(pageNum);
      y = margin + 10;
      drawInvoiceHeader(y);
      y += 7;
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    }

    doc.setFontSize(6);
    doc.setTextColor(30, 41, 59);

    let rX = margin;
    doc.setFont('helvetica', 'bold');
    invLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    doc.setFont('helvetica', 'normal');
    rX += invoiceCols[0].width;

    periodLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    rX += invoiceCols[1].width;

    subLines.forEach((l: string, li: number) => doc.text(l, rX + 1.5, y + 3.8 + li * 2.8));
    rX += invoiceCols[2].width;

    doc.text(formatAccounting(inv.grossAmountEtb || 0, ''), rX + invoiceCols[3].width - 2, y + 3.8, { align: 'right' });
    rX += invoiceCols[3].width;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(16, 149, 114);
    doc.text(formatAccounting(inv.netAmountEtb || 0, ''), rX + invoiceCols[4].width - 2, y + 3.8, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    rX += invoiceCols[4].width;

    if (hasUsdPayments) {
      doc.text(`$${formatAccounting(inv.foreignCurrencyAmount || 0, '')}`, rX + invoiceCols[5].width - 2, y + 3.8, { align: 'right' });
      rX += invoiceCols[5].width;
      doc.text(inv.status || 'Submitted', rX + invoiceCols[6].width / 2, y + 3.8, { align: 'center' });
    } else {
      doc.text(inv.status || 'Submitted', rX + invoiceCols[5].width / 2, y + 3.8, { align: 'center' });
    }

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowH, margin + contentWidth, y + rowH);
    doc.line(margin, y, margin, y + rowH);
    doc.line(margin + contentWidth, y, margin + contentWidth, y + rowH);

    let divX = margin;
    invoiceCols.slice(0, -1).forEach((c) => {
      divX += c.width;
      doc.line(divX, y, divX, y + rowH);
    });

    y += rowH;
  });

  doc.save(`Supervision_Consultant_${(project.name || 'Project').replace(/\s+/g, '_')}.pdf`);
}

export function exportConsultantAuditCSV(
  project: Project,
  consultant: SupervisionConsultantInfo,
  hasUsdPayments: boolean
): void {
  const staffHeaders = [
    'Name',
    'Position',
    'Category',
    'Date of Assignment',
    'Status',
    'Qualification',
    'Experience (Yrs)',
    'Man-Months Allocated',
    'Man-Months Input',
    'Site Station',
    'Phone',
    'Email'
  ];
  const staffRows = (consultant.personnel || []).map((p) => [
    `"${p.name || ''}"`,
    `"${p.position || ''}"`,
    `"${p.category || ''}"`,
    `"${p.assignmentDate || ''}"`,
    `"${p.status || ''}"`,
    `"${p.qualification || ''}"`,
    p.yearsExperience || 0,
    p.manMonthsAllocated || 0,
    p.manMonthsInput || 0,
    `"${p.siteStation || ''}"`,
    `"${p.contactPhone || ''}"`,
    `"${p.contactEmail || ''}"`
  ]);

  let csvContent = 'data:text/csv;charset=utf-8,';
  csvContent += '--- SUPERVISION CONSULTANT PERSONNEL DIRECTORY ---\n';
  csvContent += staffHeaders.join(',') + '\n';
  staffRows.forEach((row) => {
    csvContent += row.join(',') + '\n';
  });

  csvContent += '\n\n--- CONSULTANT INVOICES & FEE CLAIMS ---\n';
  const invHeaders = [
    'Invoice No',
    'Billing Period',
    'Submission Date',
    'Certification Date',
    'Payment Date',
    'Gross Amount ETB',
    'Advance Deduction ETB',
    'Tax Deduction ETB',
    'Net Payable ETB',
    ...(hasUsdPayments ? ['Foreign Currency USD'] : []),
    'Status',
    'Payment Ref',
    'Remarks'
  ];
  const invRows = (consultant.invoices || []).map((inv) => [
    `"${inv.invoiceNo || ''}"`,
    `"${inv.billingPeriod || ''}"`,
    `"${inv.submissionDate || ''}"`,
    `"${inv.certificationDate || ''}"`,
    `"${inv.paymentDate || ''}"`,
    inv.grossAmountEtb || 0,
    inv.advanceDeductionEtb || 0,
    inv.taxDeductionEtb || 0,
    inv.netAmountEtb || 0,
    ...(hasUsdPayments ? [inv.foreignCurrencyAmount || 0] : []),
    `"${inv.status || ''}"`,
    `"${inv.paymentReference || ''}"`,
    `"${inv.remarks || ''}"`
  ]);
  csvContent += invHeaders.join(',') + '\n';
  invRows.forEach((row) => {
    csvContent += row.join(',') + '\n';
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Consultant_Staffing_Invoices_${(project.name || 'Project').replace(/\s+/g, '_')}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
