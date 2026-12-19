import { jsPDF } from 'jspdf';
import {
  DailyActivityLaborItem,
  DailyActivityRecord,
  DailyEquipmentFleetItem,
  DailyIdleEquipmentRecord,
  DailyMaterialItem,
  DailyProductionItem,
  DailySafetyIncidentRecord,
  DailyTomorrowPlanItem,
  Project,
  User
} from '../types';
import {
  drawSafeTable,
  drawStandardPdfPageFrame,
  drawUniversalSignatureBlock,
  STRICT_1_INCH_MARGIN
} from './pdfReportEngine';
import {
  extractActivityExecutedQty,
  formatKmAccomplishment,
  formatQtyNumber,
  resolveActivityLocation,
  resolveDefaultUnitForSection,
  SummarySectionDef
} from './monthlyActivitiesPdfGenerator';

export interface DailyProgressReportPdfOptions {
  project: Project;
  dateStr: string;
  activities: DailyActivityRecord[];
  sections?: SummarySectionDef[];
  weather?: string;
  shift?: string;
  dailyKmAccomplishment?: number | string;
  dailyNotes?: string;
  isNoWorkDay?: boolean;
  noWorkReason?: string;
  noWorkNotes?: string;
  laborSummary?: DailyActivityLaborItem[];
  equipmentFleet?: DailyEquipmentFleetItem[];
  idleEquipmentList?: DailyIdleEquipmentRecord[];
  materialsList?: DailyMaterialItem[];
  productionList?: DailyProductionItem[];
  siteChallenges?: string[];
  tomorrowPlans?: DailyTomorrowPlanItem[];
  safetyIncidents?: DailySafetyIncidentRecord[];
  toolboxTalkConducted?: boolean;
  toolboxTalkTopic?: string;
  toolboxAttendees?: number;
  safetyChecklistNote?: string;
  currentUser?: User | null;
}

function formatReadableIsoDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function sanitizePdfText(val: unknown, fallback = '-'): string {
  if (val === null || val === undefined) return fallback;
  const str = String(val).replace(/\s+/g, ' ').trim();
  return str.length > 0 ? str : fallback;
}

export function generateDailyProgressReportPdf(options: DailyProgressReportPdfOptions): jsPDF {
  const { project, dateStr } = options;
  const doc = new jsPDF('l', 'pt', 'a4');
  const margin = STRICT_1_INCH_MARGIN;
  const pageHeight = doc.internal.pageSize.getHeight();
  let pageNumber = 1;

  const drawFrame = (pNo: number) =>
    drawStandardPdfPageFrame(doc, pNo, 0, {
      margin,
      title: 'DAILY ROAD CONSTRUCTION PROGRESS, SAFETY & EQUIPMENT REPORT (DPR)',
      subtitle: `PROJECT: ${(project.name || 'ROAD PROJECT').toUpperCase()} • DATE: ${formatReadableIsoDate(dateStr).toUpperCase()} (${dateStr})`,
      projectCode: `DPR-${dateStr}`,
      footerText: 'ETHIOPIAN ROADS ADMINISTRATION • OFFICIAL DAILY SITE LOG, SAFETY & EQUIPMENT REGISTER'
    });

  let frame = drawFrame(pageNumber);
  const contentWidth = frame.contentWidth;
  const contentX = frame.contentX;
  const contentBottom = frame.contentBottom;
  let curY = frame.contentY;

  const ensureSpace = (needed: number) => {
    if (curY + needed > contentBottom) {
      doc.addPage();
      pageNumber += 1;
      frame = drawFrame(pageNumber);
      curY = frame.contentY;
    }
  };

  const drawSectionHeading = (title: string, accentRgb: [number, number, number] = [30, 64, 175]) => {
    ensureSpace(34);
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(contentX, curY + 1, 3, 11, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title, contentX + 8, curY + 10);
    curY += 16;
  };

  const dayActivities = (options.activities || []).filter(a => a.date === dateStr);
  const laborSummary = options.laborSummary || [];
  const equipmentFleet = options.equipmentFleet || [];
  const idleEquipmentList = options.idleEquipmentList || [];
  const materialsList = options.materialsList || [];
  const productionList = options.productionList || [];
  const safetyIncidents = options.safetyIncidents || [];
  const siteChallenges = options.siteChallenges || [];
  const tomorrowPlans = options.tomorrowPlans || [];

  const totalCrew = laborSummary.reduce((sum, l) => sum + (Number(l.count) || 0), 0);
  const operatingUnits = equipmentFleet.reduce((sum, eq) => sum + (Number(eq.operatingCount) || 0), 0);
  const fleetIdleUnits = equipmentFleet.reduce(
    (sum, eq) => sum + (Number(eq.standbyCount) || 0) + (Number(eq.breakdownCount) || 0) + (Number(eq.maintenanceCount) || 0),
    0
  );
  const registeredIdleUnits = idleEquipmentList.reduce((sum, eq) => sum + Math.max(1, Number(eq.quantity) || 1), 0);
  const totalIdleHours = idleEquipmentList.reduce(
    (sum, eq) => sum + ((Number(eq.idleHours) || 0) * Math.max(1, Number(eq.quantity) || 1)),
    0
  );

  const parsedKm =
    options.dailyKmAccomplishment !== undefined && String(options.dailyKmAccomplishment).trim() !== ''
      ? Number(options.dailyKmAccomplishment)
      : 0;
  const safeDailyKm = Number.isFinite(parsedKm) && parsedKm >= 0 ? parsedKm : 0;

  // 0. Project Metadata & Site Conditions Ribbon
  const ribbonHeight = 36;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.roundedRect(contentX, curY, contentWidth, ribbonHeight, 4, 4, 'FD');

  const halfW = (contentWidth - 20) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  const leftLine1 = doc.splitTextToSize(
    `PROJECT: ${sanitizePdfText(project.name, 'Road Project')}   |   DIRECTORATE: ${sanitizePdfText(project.programDirectorate, 'ERA')}   |   PMO: ${sanitizePdfText(project.pmo, 'PMO')}`,
    halfW
  )[0];
  doc.text(leftLine1, contentX + 8, curY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  const leftLine2 = doc.splitTextToSize(
    `Contractor: ${sanitizePdfText(project.contractor, 'N/A')}   |   Consultant: ${sanitizePdfText(project.supervisionConsultant?.firmName || project.consultant, 'N/A')}`,
    halfW
  )[0];
  doc.text(leftLine2, contentX + 8, curY + 26);

  const rightX = contentX + contentWidth / 2 + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  const rightLine1 = doc.splitTextToSize(
    `REPORT DATE: ${dateStr} (${formatReadableIsoDate(dateStr)})   |   STATUS: ${options.isNoWorkDay ? 'STANDSTILL DAY' : 'ACTIVE WORKDAY'}`,
    halfW
  )[0];
  doc.text(rightLine1, rightX, curY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  const rightLine2 = doc.splitTextToSize(
    `Weather: ${sanitizePdfText(options.weather, 'Sunny')}   |   Shift: ${sanitizePdfText(options.shift, 'Day Shift')}   |   Toolbox Talk: ${options.toolboxTalkConducted ? `Conducted (${options.toolboxAttendees || 0} crew)` : 'Not Logged'}`,
    halfW
  )[0];
  doc.text(rightLine2, rightX, curY + 26);

  curY += ribbonHeight + 8;

  // KPI Snapshot Strip (5 Cards)
  const kpiGap = 8;
  const kpiW = (contentWidth - kpiGap * 4) / 5;
  const kpiH = 36;
  const kpiCards = [
    {
      label: 'ROADWORK ENTRIES',
      value: `${dayActivities.length} Items`,
      sub: `${new Set(dayActivities.map(a => a.activityType)).size} active sections`,
      fill: [239, 246, 255] as [number, number, number],
      border: [191, 219, 254] as [number, number, number],
      valRgb: [30, 64, 175] as [number, number, number]
    },
    {
      label: 'DAILY KM ACCOMPLISHED',
      value: `${formatKmAccomplishment(safeDailyKm)} km`,
      sub: 'Logged road length output',
      fill: [236, 253, 245] as [number, number, number],
      border: [167, 243, 208] as [number, number, number],
      valRgb: [5, 150, 105] as [number, number, number]
    },
    {
      label: 'SITE WORKFORCE',
      value: `${totalCrew} Crew`,
      sub: `${laborSummary.filter(l => (l.count || 0) > 0).length} active categories`,
      fill: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      valRgb: [15, 23, 42] as [number, number, number]
    },
    {
      label: 'FLEET & IDLE EQUIPMENT',
      value: `${operatingUnits} Op / ${Math.max(registeredIdleUnits, fleetIdleUnits)} Idle`,
      sub: `${registeredIdleUnits} registered (${totalIdleHours.toFixed(1)} idle hrs)`,
      fill: registeredIdleUnits > 0 || fleetIdleUnits > 0 ? [255, 251, 235] as [number, number, number] : [248, 250, 252] as [number, number, number],
      border: registeredIdleUnits > 0 || fleetIdleUnits > 0 ? [253, 230, 138] as [number, number, number] : [203, 213, 225] as [number, number, number],
      valRgb: registeredIdleUnits > 0 || fleetIdleUnits > 0 ? [180, 83, 9] as [number, number, number] : [15, 23, 42] as [number, number, number]
    },
    {
      label: 'SAFETY & HSE INCIDENTS',
      value: safetyIncidents.length === 0 ? '0 (Safe Day)' : `${safetyIncidents.length} Incident(s)`,
      sub: safetyIncidents.length === 0 ? 'Zero harm certified' : `Highest: ${safetyIncidents.some(i => i.severity === 'Critical') ? 'Critical' : safetyIncidents.some(i => i.severity === 'High') ? 'High' : 'Moderate/Low'}`,
      fill: safetyIncidents.length === 0 ? [236, 253, 245] as [number, number, number] : [255, 241, 242] as [number, number, number],
      border: safetyIncidents.length === 0 ? [167, 243, 208] as [number, number, number] : [254, 205, 211] as [number, number, number],
      valRgb: safetyIncidents.length === 0 ? [5, 150, 105] as [number, number, number] : [225, 29, 72] as [number, number, number]
    }
  ];

  kpiCards.forEach((c, idx) => {
    const cx = contentX + idx * (kpiW + kpiGap);
    doc.setFillColor(c.fill[0], c.fill[1], c.fill[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.roundedRect(cx, curY, kpiW, kpiH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.7);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(c.label, kpiW - 12)[0], cx + 6, curY + 10.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(c.valRgb[0], c.valRgb[1], c.valRgb[2]);
    doc.text(doc.splitTextToSize(c.value, kpiW - 12)[0], cx + 6, curY + 23);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(c.sub, kpiW - 12)[0], cx + 6, curY + 31.5);
  });

  curY += kpiH + 10;

  // Standstill notice if applicable
  if (options.isNoWorkDay) {
    ensureSpace(38);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(contentX, curY, contentWidth, 30, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(146, 64, 14);
    doc.text(`STANDSTILL / NO CONSTRUCTION WORK RECORDED (${sanitizePdfText(options.noWorkReason, 'Standstill')})`, contentX + 8, curY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(120, 53, 15);
    const notesLine = doc.splitTextToSize(sanitizePdfText(options.noWorkNotes, 'No additional standstill remarks logged.'), contentWidth - 16)[0];
    doc.text(notesLine, contentX + 8, curY + 23);
    curY += 38;
  }

  // 1. ROAD CONSTRUCTION ACTIVITIES EXECUTION REGISTER
  drawSectionHeading(`1. ROAD CONSTRUCTION ACTIVITIES EXECUTION REGISTER (${dayActivities.length} ENTRIES)`, [37, 99, 235]);

  if (dayActivities.length === 0) {
    ensureSpace(30);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(contentX, curY, contentWidth, 24, 3, 3, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`No road construction work items were recorded for ${dateStr}.`, contentX + 10, curY + 15);
    curY += 32;
  } else {
    const sections = options.sections || [];
    const activityRows = dayActivities.map(act => {
      const secMatch = sections.find(s => s.id === act.activityType);
      const secLabel = secMatch ? `${secMatch.customLabel || secMatch.id}. ${secMatch.name}` : (act.activityName || act.activityType || '-');
      const unit = act.unit || resolveDefaultUnitForSection(act.activityType);
      const execVal = extractActivityExecutedQty(act);
      const fromStn = resolveActivityLocation(act);
      const stationDisplay = act.endStationKm && fromStn !== '-' && !fromStn.includes(act.endStationKm)
        ? `${fromStn} - ${act.endStationKm}`
        : fromStn;
      const statusStr = act.isComplete ? 'Completed' : (act.status || act.qcStatus || 'In Progress');

      return {
        section: secLabel,
        description: sanitizePdfText(act.description || act.activityName, '-'),
        station: stationDisplay,
        side: sanitizePdfText(act.side, 'Full Width'),
        unit,
        executed: `${formatQtyNumber(execVal, unit)} ${unit}`,
        remarks: sanitizePdfText(act.remarks, '-'),
        status: statusStr
      };
    });

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [15, 23, 42],
      headerTextColor: [255, 255, 255],
      headerFontSize: 7,
      fontSize: 6.6,
      rowPadding: 3,
      columns: [
        { header: 'Section / Activity', dataKey: 'section', widthPercent: 18, align: 'left' },
        { header: 'Description of Work', dataKey: 'description', widthPercent: 25, align: 'left' },
        { header: 'Station / Location', dataKey: 'station', widthPercent: 14, align: 'center' },
        { header: 'Side', dataKey: 'side', widthPercent: 7, align: 'center' },
        { header: 'Unit', dataKey: 'unit', widthPercent: 6, align: 'center' },
        { header: 'Daily Executed', dataKey: 'executed', widthPercent: 10, align: 'right' },
        { header: 'Remarks & Observations', dataKey: 'remarks', widthPercent: 12, align: 'left' },
        { header: 'Status', dataKey: 'status', widthPercent: 8, align: 'center' }
      ],
      rows: activityRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  // 2. ROAD CONSTRUCTION SAFETY, HSE & INCIDENT REPORTING FORMAT
  drawSectionHeading(`2. SITE SAFETY COMPLIANCE & INCIDENT REPORTING FORMAT (${safetyIncidents.length} INCIDENT${safetyIncidents.length === 1 ? '' : 'S'})`, [225, 29, 72]);

  ensureSpace(34);
  const hseNoteText = sanitizePdfText(
    options.safetyChecklistNote,
    'PPE compliance, work-zone traffic signage, flagmen deployment, and excavation shoring verified.'
  );
  const hseTopicText = sanitizePdfText(options.toolboxTalkTopic, 'Daily Roadwork Hazard & Traffic Safety Briefing');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  const hseLines = doc.splitTextToSize(
    `Toolbox Talk: ${options.toolboxTalkConducted ? 'YES (Conducted)' : 'NO / Pending'}  |  Topic: ${hseTopicText}  |  Attendees: ${options.toolboxAttendees || 0}  |  HSE Check: ${hseNoteText}`,
    contentWidth - 16
  ) as string[];
  const hseBoxH = Math.max(24, hseLines.length * 8.5 + 10);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(contentX, curY, contentWidth, hseBoxH, 3, 3, 'FD');
  hseLines.forEach((line, i) => {
    doc.setTextColor(30, 41, 59);
    doc.text(line, contentX + 8, curY + 11 + i * 8.5);
  });
  curY += hseBoxH + 6;

  if (safetyIncidents.length === 0) {
    ensureSpace(28);
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(110, 231, 183);
    doc.roundedRect(contentX, curY, contentWidth, 24, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(6, 95, 70);
    doc.text(
      `SAFE WORKDAY CERTIFICATION: Zero (0) safety incidents, near-misses, or work-zone traffic accidents reported on ${dateStr}.`,
      contentX + 10,
      curY + 15
    );
    curY += 32;
  } else {
    const incidentRows = safetyIncidents.map((inc, idx) => ({
      no: String(idx + 1),
      time: sanitizePdfText(inc.time, '-'),
      station: sanitizePdfText(inc.locationStation, 'Site'),
      type: sanitizePdfText(inc.incidentType, 'Incident'),
      severity: sanitizePdfText(inc.severity, 'Moderate'),
      persons: sanitizePdfText(inc.personsInvolved, '0 / None'),
      description: sanitizePdfText(inc.description, '-'),
      action: sanitizePdfText(inc.immediateAction, '-'),
      status: `${sanitizePdfText(inc.status, 'Open')}${inc.reportedTo ? ` (${inc.reportedTo})` : ''}`
    }));

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [159, 18, 57],
      headerTextColor: [255, 255, 255],
      headerFontSize: 6.8,
      fontSize: 6.4,
      rowPadding: 3,
      columns: [
        { header: '#', dataKey: 'no', widthPercent: 4, align: 'center' },
        { header: 'Time', dataKey: 'time', widthPercent: 7, align: 'center' },
        { header: 'Station / Location', dataKey: 'station', widthPercent: 13, align: 'left' },
        { header: 'Incident Type', dataKey: 'type', widthPercent: 14, align: 'left' },
        { header: 'Severity', dataKey: 'severity', widthPercent: 8, align: 'center' },
        { header: 'Persons Involved', dataKey: 'persons', widthPercent: 11, align: 'left' },
        { header: 'Incident Description', dataKey: 'description', widthPercent: 18, align: 'left' },
        { header: 'Immediate Corrective Action', dataKey: 'action', widthPercent: 16, align: 'left' },
        { header: 'Status / Reported To', dataKey: 'status', widthPercent: 9, align: 'center' }
      ],
      rows: incidentRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  // 3. EQUIPMENT FLEET DEPLOYMENT & REGISTERED IDLE EQUIPMENT
  drawSectionHeading(`3. EQUIPMENT FLEET DEPLOYMENT & IDLE EQUIPMENT REGISTER (${registeredIdleUnits} IDLE UNIT${registeredIdleUnits === 1 ? '' : 'S'})`, [217, 119, 6]);

  if (equipmentFleet.length > 0) {
    const fleetRows = equipmentFleet.map(eq => {
      const actLabel = [
        eq.activitySectionId ? `Sec ${eq.activitySectionId}` : '',
        eq.activityName || ''
      ].filter(Boolean).join(' · ') || 'General Site';
      const locLabel = eq.locationStation ? `@ ${eq.locationStation}` : '';
      const statusLabel = eq.dailyStatus || ((eq.breakdownCount || 0) > 0 ? 'Breakdown' : (eq.maintenanceCount || 0) > 0 ? 'Maint.' : (eq.standbyCount || 0) > 0 ? 'Standby' : 'Operating');
      return {
        plate: sanitizePdfText(eq.plateNumber, '-'),
        name: sanitizePdfText(eq.name, 'Machine'),
        status: statusLabel,
        activityLoc: sanitizePdfText([actLabel, locLabel].filter(Boolean).join(' '), 'General Site'),
        resources: sanitizePdfText(eq.deployedResources || eq.remarks, '-'),
        op: String(eq.operatingCount ?? 0),
        st: String(eq.standbyCount ?? 0),
        brk: String(eq.breakdownCount ?? 0),
        hrs: `${Number(eq.workingHours || 0).toFixed(1)} h`
      };
    });

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [30, 41, 59],
      headerTextColor: [255, 255, 255],
      headerFontSize: 6.3,
      fontSize: 6.1,
      rowPadding: 2.5,
      columns: [
        { header: 'Plate No.', dataKey: 'plate', widthPercent: 12, align: 'center' },
        { header: 'Equipment', dataKey: 'name', widthPercent: 17, align: 'left' },
        { header: 'Status', dataKey: 'status', widthPercent: 9, align: 'center' },
        { header: 'Activity & Location', dataKey: 'activityLoc', widthPercent: 22, align: 'left' },
        { header: 'Resources / Notes', dataKey: 'resources', widthPercent: 18, align: 'left' },
        { header: 'Op.', dataKey: 'op', widthPercent: 5, align: 'center' },
        { header: 'Stb.', dataKey: 'st', widthPercent: 5, align: 'center' },
        { header: 'Brk.', dataKey: 'brk', widthPercent: 5, align: 'center' },
        { header: 'Hrs', dataKey: 'hrs', widthPercent: 7, align: 'center' }
      ],
      rows: fleetRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  ensureSpace(34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(180, 83, 9);
  doc.text(`3B. REGISTERED IDLE / NON-WORKING EQUIPMENT LOG (${idleEquipmentList.length} ENTRIES • ${totalIdleHours.toFixed(1)} TOTAL IDLE MACHINE-HRS)`, contentX, curY + 8);
  curY += 13;

  if (idleEquipmentList.length === 0) {
    ensureSpace(26);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(contentX, curY, contentWidth, 22, 3, 3, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text('No separate idle equipment entries registered for this workday.', contentX + 10, curY + 14);
    curY += 28;
  } else {
    const idleRows = idleEquipmentList.map((eq, idx) => ({
      no: String(idx + 1),
      name: sanitizePdfText(eq.equipmentName, 'Equipment'),
      plate: sanitizePdfText(eq.plateOrSerialNo, '-'),
      type: sanitizePdfText(eq.capacityOrType, '-'),
      qty: String(Math.max(1, Number(eq.quantity) || 1)),
      category: sanitizePdfText(eq.idleCategory, 'Standby'),
      hours: `${Number(eq.idleHours || 0).toFixed(1)} h`,
      station: sanitizePdfText(eq.stationLocation, 'Camp / Site'),
      reason: sanitizePdfText(eq.reasonAndAction, '-')
    }));

    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [180, 83, 9],
      headerTextColor: [255, 255, 255],
      headerFontSize: 6.8,
      fontSize: 6.4,
      rowPadding: 2.8,
      columns: [
        { header: '#', dataKey: 'no', widthPercent: 4, align: 'center' },
        { header: 'Idle Machine / Equipment', dataKey: 'name', widthPercent: 17, align: 'left' },
        { header: 'Plate / Serial #', dataKey: 'plate', widthPercent: 10, align: 'center' },
        { header: 'Capacity / Type', dataKey: 'type', widthPercent: 11, align: 'left' },
        { header: 'Qty', dataKey: 'qty', widthPercent: 5, align: 'center' },
        { header: 'Idle Category', dataKey: 'category', widthPercent: 15, align: 'left' },
        { header: 'Idle Hrs', dataKey: 'hours', widthPercent: 7, align: 'center' },
        { header: 'Location / Station', dataKey: 'station', widthPercent: 11, align: 'left' },
        { header: 'Root Cause & Recovery Plan', dataKey: 'reason', widthPercent: 20, align: 'left' }
      ],
      rows: idleRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  // 4. WORKFORCE, MATERIALS & PLANT PRODUCTION SUMMARY
  if (laborSummary.some(l => (l.count || 0) > 0) || materialsList.length > 0 || productionList.length > 0) {
    drawSectionHeading('4. WORKFORCE DEPLOYMENT, MATERIALS & PLANT PRODUCTION', [79, 70, 229]);

    if (laborSummary.some(l => (l.count || 0) > 0)) {
      const laborRows = laborSummary.map(l => ({
        role: l.category,
        count: String(Number(l.count) || 0),
        share: totalCrew > 0 ? `${Math.round(((Number(l.count) || 0) / totalCrew) * 100)}%` : '0%'
      }));
      curY = drawSafeTable(doc, {
        startY: curY,
        margin: contentX,
        maxWidth: contentWidth,
        headerBgColor: [55, 48, 163],
        headerTextColor: [255, 255, 255],
        headerFontSize: 6.8,
        fontSize: 6.5,
        rowPadding: 2.5,
        columns: [
          { header: 'Workforce Role / Category', dataKey: 'role', widthPercent: 60, align: 'left' },
          { header: 'Headcount', dataKey: 'count', widthPercent: 20, align: 'center' },
          { header: 'Workforce Share', dataKey: 'share', widthPercent: 20, align: 'center' }
        ],
        rows: laborRows,
        onPageBreak: () => {
          pageNumber += 1;
          frame = drawFrame(pageNumber);
          return frame.contentY;
        }
      });
    }

    if (materialsList.length > 0) {
      const matRows = materialsList.map(m => ({
        material: sanitizePdfText(m.material, '-'),
        unit: sanitizePdfText(m.unit, 'Unit'),
        received: String(Number(m.received) || 0),
        used: String(Number(m.used) || 0),
        balance: String(m.balance ?? Math.max(0, (Number(m.received) || 0) - (Number(m.used) || 0))),
        remarks: sanitizePdfText(m.remarks, '-')
      }));
      curY = drawSafeTable(doc, {
        startY: curY,
        margin: contentX,
        maxWidth: contentWidth,
        headerBgColor: [15, 118, 110],
        headerTextColor: [255, 255, 255],
        headerFontSize: 6.8,
        fontSize: 6.4,
        rowPadding: 2.5,
        columns: [
          { header: 'Construction Material', dataKey: 'material', widthPercent: 32, align: 'left' },
          { header: 'Unit', dataKey: 'unit', widthPercent: 10, align: 'center' },
          { header: 'Received', dataKey: 'received', widthPercent: 12, align: 'right' },
          { header: 'Used Today', dataKey: 'used', widthPercent: 12, align: 'right' },
          { header: 'Balance', dataKey: 'balance', widthPercent: 12, align: 'right' },
          { header: 'Source / Remarks', dataKey: 'remarks', widthPercent: 22, align: 'left' }
        ],
        rows: matRows,
        onPageBreak: () => {
          pageNumber += 1;
          frame = drawFrame(pageNumber);
          return frame.contentY;
        }
      });
    }

    if (productionList.length > 0) {
      const prodRows = productionList.map(p => ({
        facility: sanitizePdfText(p.facilityName, '-'),
        item: sanitizePdfText(p.itemProduced, '-'),
        unit: sanitizePdfText(p.unit, '-'),
        target: String(Number(p.targetOutput) || 0),
        actual: String(Number(p.actualOutput) || 0),
        hours: `${Number(p.operatingHours || 0).toFixed(1)} h`,
        remarks: sanitizePdfText(p.remarks, '-')
      }));
      curY = drawSafeTable(doc, {
        startY: curY,
        margin: contentX,
        maxWidth: contentWidth,
        headerBgColor: [51, 65, 85],
        headerTextColor: [255, 255, 255],
        headerFontSize: 6.8,
        fontSize: 6.4,
        rowPadding: 2.5,
        columns: [
          { header: 'Plant / Facility', dataKey: 'facility', widthPercent: 24, align: 'left' },
          { header: 'Material Produced', dataKey: 'item', widthPercent: 24, align: 'left' },
          { header: 'Unit', dataKey: 'unit', widthPercent: 8, align: 'center' },
          { header: 'Target', dataKey: 'target', widthPercent: 10, align: 'right' },
          { header: 'Actual Today', dataKey: 'actual', widthPercent: 11, align: 'right' },
          { header: 'Run Hrs', dataKey: 'hours', widthPercent: 8, align: 'center' },
          { header: 'Remarks', dataKey: 'remarks', widthPercent: 15, align: 'left' }
        ],
        rows: prodRows,
        onPageBreak: () => {
          pageNumber += 1;
          frame = drawFrame(pageNumber);
          return frame.contentY;
        }
      });
    }
  }

  // 5. DAILY NOTES, FIELD CHALLENGES & TOMORROW'S WORK PLAN
  drawSectionHeading('5. DAILY FIELD NOTES, CHALLENGES & WORK PLAN FOR TOMORROW', [15, 23, 42]);

  const notesStr = sanitizePdfText(options.dailyNotes, 'No additional Construction Manager notes recorded for this date.');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  const wrappedNotes = doc.splitTextToSize(`Daily Notes: ${notesStr}`, contentWidth - 16) as string[];
  const notesBoxH = Math.max(26, wrappedNotes.length * 9 + 10);
  ensureSpace(notesBoxH + 8);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(contentX, curY, contentWidth, notesBoxH, 3, 3, 'FD');
  doc.setTextColor(30, 41, 59);
  wrappedNotes.forEach((line, idx) => {
    doc.text(line, contentX + 8, curY + 12 + idx * 9);
  });
  curY += notesBoxH + 8;

  if (siteChallenges.length > 0) {
    const chRows = siteChallenges.map((c, idx) => ({ no: String(idx + 1), challenge: sanitizePdfText(c, '-') }));
    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [180, 83, 9],
      headerTextColor: [255, 255, 255],
      headerFontSize: 6.8,
      fontSize: 6.5,
      rowPadding: 2.5,
      columns: [
        { header: '#', dataKey: 'no', widthPercent: 6, align: 'center' },
        { header: 'Problems & Field Challenges', dataKey: 'challenge', widthPercent: 94, align: 'left' }
      ],
      rows: chRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  if (tomorrowPlans.length > 0) {
    const plRows = tomorrowPlans.map((p, idx) => ({
      no: String(idx + 1),
      area: sanitizePdfText(p.area, '-'),
      desc: sanitizePdfText(p.description, '-'),
      target: `${Number(p.target) || 0} ${sanitizePdfText(p.unit, '')}`,
      remarks: sanitizePdfText(p.remarks, '-')
    }));
    curY = drawSafeTable(doc, {
      startY: curY,
      margin: contentX,
      maxWidth: contentWidth,
      headerBgColor: [30, 58, 138],
      headerTextColor: [255, 255, 255],
      headerFontSize: 6.8,
      fontSize: 6.5,
      rowPadding: 2.5,
      columns: [
        { header: '#', dataKey: 'no', widthPercent: 5, align: 'center' },
        { header: 'Planned Station / Area', dataKey: 'area', widthPercent: 22, align: 'left' },
        { header: 'Planned Roadwork Activity', dataKey: 'desc', widthPercent: 40, align: 'left' },
        { header: 'Target Qty', dataKey: 'target', widthPercent: 13, align: 'right' },
        { header: 'Assigned Resources / Remarks', dataKey: 'remarks', widthPercent: 20, align: 'left' }
      ],
      rows: plRows,
      onPageBreak: () => {
        pageNumber += 1;
        frame = drawFrame(pageNumber);
        return frame.contentY;
      }
    });
  }

  // Official Sign-off Block
  if (curY + 80 > pageHeight - margin - 25) {
    doc.addPage();
    pageNumber += 1;
    frame = drawFrame(pageNumber);
    curY = frame.contentY;
  }

  drawUniversalSignatureBlock(doc, options.currentUser, {
    y: curY,
    margin: contentX,
    contentWidth,
    orientation: 'landscape'
  });

  return doc;
}

export function downloadDailyProgressReportPdf(options: DailyProgressReportPdfOptions): string {
  const doc = generateDailyProgressReportPdf(options);
  const safeName = (options.project.name || 'Project')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const filename = `ERA_Daily_Progress_Report_${safeName}_${options.dateStr}.pdf`;
  doc.save(filename);
  return filename;
}
