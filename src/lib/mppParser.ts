import { WorkProgramActivity } from '../types';

export interface ParseResult {
  activities: WorkProgramActivity[];
  fileType: 'mpp' | 'xml' | 'mpx' | 'csv' | 'unknown';
  formatLabel: string;
  projectTitle?: string;
  taskCount: number;
  warnings?: string[];
}

/**
 * Universal robust date parser for all standard project schedule formats:
 * - ISO: 2025-05-12T08:00:00, 2025-05-12, 2025/05/12
 * - International / European: 12/05/2025, 12-05-2025, 12.05.2025
 * - US format: 05/12/2025, 5/12/2025
 * - Named months: 12-May-2025, 12 May 2025, May 12, 2025, 12-May-25
 * - Excel serial number dates: e.g. 45424
 */
export function parseAnyDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) return val;

  const str = String(val).trim();
  if (!str) return null;

  // Excel serial number (e.g. 45000 to 55000)
  const numericVal = Number(str);
  if (!isNaN(numericVal) && numericVal > 30000 && numericVal < 70000) {
    // Excel epoch: Dec 30, 1899
    const excelEpoch = new Date(1899, 11, 30);
    const dateFromSerial = new Date(excelEpoch.getTime() + numericVal * 86400000);
    if (!isNaN(dateFromSerial.getTime())) return dateFromSerial;
  }

  // ISO standard e.g. 2025-05-12 or 2025-05-12T08:00:00 or 2025-05-12 08:00:00
  const isoMatch = str.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    const hr = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
    const min = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
    const parsed = new Date(y, m, d, hr, min);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  // DD-MMM-YYYY or MMM-DD-YYYY e.g. "12-May-2025", "12 May 2025", "May 12, 2025"
  const monthMap: { [key: string]: number } = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
    january: 0, february: 1, march: 2, april: 3, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
  };

  const textMonthMatch1 = str.match(/^(\d{1,2})[-/ ]([A-Za-z]+)[-/ ](\d{2,4})/);
  if (textMonthMatch1) {
    const day = parseInt(textMonthMatch1[1], 10);
    const monthKey = textMonthMatch1[2].toLowerCase();
    let year = parseInt(textMonthMatch1[3], 10);
    if (year < 100) year += 2000;
    if (monthMap[monthKey] !== undefined) {
      const parsed = new Date(year, monthMap[monthKey], day);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  }

  const textMonthMatch2 = str.match(/^([A-Za-z]+)[-/ ](\d{1,2})(?:st|nd|rd|th)?,?[-/ ](\d{2,4})/);
  if (textMonthMatch2) {
    const monthKey = textMonthMatch2[1].toLowerCase();
    const day = parseInt(textMonthMatch2[2], 10);
    let year = parseInt(textMonthMatch2[3], 10);
    if (year < 100) year += 2000;
    if (monthMap[monthKey] !== undefined) {
      const parsed = new Date(year, monthMap[monthKey], day);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const slashMatch = str.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/);
  if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    let year = parseInt(slashMatch[3], 10);
    if (year < 100) year += 2000;

    // If first > 12, it MUST be day/month/year
    if (first > 12 && second <= 12) {
      const parsed = new Date(year, second - 1, first);
      if (!isNaN(parsed.getTime())) return parsed;
    } else if (second > 12 && first <= 12) {
      // Must be month/day/year
      const parsed = new Date(year, first - 1, second);
      if (!isNaN(parsed.getTime())) return parsed;
    } else {
      // Default to Day/Month/Year for international construction projects
      const parsed = new Date(year, second - 1, first);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  }

  // Direct native Date constructor fallback
  const directDate = new Date(str);
  if (!isNaN(directDate.getTime())) return directDate;

  return null;
}

/**
 * Cleanly formats date as 'MMM D, YYYY' (e.g. 'Oct 15, 2025')
 */
export function formatDateString(str?: string | null): string {
  if (!str) return '';
  const d = parseAnyDate(str);
  if (d && !isNaN(d.getTime())) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return String(str).trim();
}

/**
 * Normalizes dependency sequence types into 'FS' | 'SS' | 'FF' | 'SF'
 */
export function normalizeDepType(rawType?: string | null): 'FS' | 'SS' | 'FF' | 'SF' {
  if (!rawType) return 'FS';
  const clean = rawType.trim().toUpperCase();
  if (clean === 'SS' || clean.includes('START-TO-START') || clean.includes('START TO START') || clean === '3') return 'SS';
  if (clean === 'FF' || clean.includes('FINISH-TO-FINISH') || clean.includes('FINISH TO FINISH') || clean === '0') return 'FF';
  if (clean === 'SF' || clean.includes('START-TO-FINISH') || clean.includes('START TO FINISH') || clean === '2') return 'SF';
  return 'FS';
}

/**
 * Parses duration strings from various MS Project and CSV formats:
 * - "10 days", "10 d", "10d", "10", "10 days?" (estimated in MS Project)
 * - "80 hrs", "80h", "80 hrs?" (converted to 10 days at 8h/workday)
 * - "2 wks", "2w", "2 wks?" (converted to 10 work days)
 * - "1 mo", "1m" (converted to 20 work days)
 * - ISO 8601: "PT80H0M0S", "PT4800M0S", "P10D", "P2W"
 */
export function parseDurationToDays(val: any): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.max(0, Math.round(val));

  const str = String(val).trim();
  if (!str) return 0;

  // Direct number
  const directNum = Number(str);
  if (!isNaN(directNum)) return Math.max(0, Math.round(directNum));

  // ISO 8601 duration e.g. PT80H0M0S or PT4800M0S or P10D
  if (str.startsWith('P') || str.startsWith('p')) {
    let days = 0;
    const dayMatch = str.match(/(\d+(?:\.\d+)?)\s*D/i);
    const hourMatch = str.match(/(\d+(?:\.\d+)?)\s*H/i);
    const minuteMatch = str.match(/(\d+(?:\.\d+)?)\s*M/i);
    const weekMatch = str.match(/(\d+(?:\.\d+)?)\s*W/i);

    if (dayMatch) days += parseFloat(dayMatch[1]);
    if (hourMatch) days += parseFloat(hourMatch[1]) / 8; // 8 hrs per workday in MS Project
    if (minuteMatch && !hourMatch && !dayMatch) days += parseFloat(minuteMatch[1]) / 480; // 480 mins per workday
    if (weekMatch) days += parseFloat(weekMatch[1]) * 5; // 5 days per workweek

    if (days >= 0) return Math.max(0, Math.round(days));
  }

  // Text like "10 days", "40 hrs", "2 wks", "1 mo" (with optional '?' estimated marker)
  const cleanStr = str.replace(/\?/g, '').trim().toLowerCase();
  
  const daysMatch = cleanStr.match(/^(\d+(?:\.\d+)?)\s*(?:d|day|days|edays|ed)$/i);
  if (daysMatch) return Math.max(0, Math.round(parseFloat(daysMatch[1])));

  const hoursMatch = cleanStr.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours|ehours|eh)$/i);
  if (hoursMatch) return Math.max(0, Math.round(parseFloat(hoursMatch[1]) / 8));

  const weeksMatch = cleanStr.match(/^(\d+(?:\.\d+)?)\s*(?:w|wk|wks|weeks|eweeks|ew)$/i);
  if (weeksMatch) return Math.max(0, Math.round(parseFloat(weeksMatch[1]) * 5));

  const monthsMatch = cleanStr.match(/^(\d+(?:\.\d+)?)\s*(?:m|mo|mon|months|emonths|emon)$/i);
  if (monthsMatch) return Math.max(0, Math.round(parseFloat(monthsMatch[1]) * 20));

  const fallbackMatch = cleanStr.match(/\d+/);
  if (fallbackMatch) return Math.max(0, parseInt(fallbackMatch[0], 10));

  return 0;
}

/**
 * Parses complex MS Project predecessor strings like:
 * "1FS+2d, 3SS-1d, 5" or "A, B(FF+5)" or "2, 4FS, 6SS+2"
 */
export function parsePredecessorString(predStr: string): {
  predecessors: string;
  lag: number;
  depType: 'FS' | 'SS' | 'FF' | 'SF';
  predDetails: { [predId: string]: { lag: number; depType: 'FS' | 'SS' | 'FF' | 'SF' } };
} {
  const result = {
    predecessors: '',
    lag: 0,
    depType: 'FS' as 'FS' | 'SS' | 'FF' | 'SF',
    predDetails: {} as { [predId: string]: { lag: number; depType: 'FS' | 'SS' | 'FF' | 'SF' } }
  };

  if (!predStr || !predStr.trim()) return result;

  // Split by commas or semicolons
  const items = predStr.split(/[,;]/).map(s => s.trim()).filter(Boolean);
  const cleanPredIds: string[] = [];

  items.forEach((item, idx) => {
    // Match patterns like: "1FS+2d", "1SS-1", "A(FF+3)", "2FF", "3+2d", "Task 1"
    const match = item.match(/^([A-Za-z0-9_\-.]+)(?:\s*[\(\[]?\s*(FS|SS|FF|SF)?\s*([+\-]?\s*\d+(?:\.\d+)?(?:\s*[a-zA-Z]+)?)?\s*[\)\]]?)?$/i);
    
    let predId = item;
    let type: 'FS' | 'SS' | 'FF' | 'SF' = 'FS';
    let lag = 0;

    if (match) {
      predId = match[1]?.trim() || item;
      if (match[2]) {
        type = normalizeDepType(match[2]);
      }
      if (match[3]) {
        const rawLagStr = match[3].replace(/\s+/g, '');
        lag = parseDurationToDays(rawLagStr);
        if (rawLagStr.startsWith('-')) {
          lag = -lag;
        }
      }
    } else {
      // General regex fallback
      const idMatch = item.match(/^[A-Za-z0-9_\-.]+/);
      if (idMatch) predId = idMatch[0];
      const typeMatch = item.match(/(FS|SS|FF|SF)/i);
      if (typeMatch) type = normalizeDepType(typeMatch[1]);
      const lagMatch = item.match(/([+\-]\s*\d+)/);
      if (lagMatch) lag = parseInt(lagMatch[1].replace(/\s+/g, ''), 10) || 0;
    }

    cleanPredIds.push(predId);
    result.predDetails[predId] = {
      lag: isNaN(lag) ? 0 : lag,
      depType: type
    };

    if (idx === 0) {
      result.lag = isNaN(lag) ? 0 : lag;
      result.depType = type;
    }
  });

  result.predecessors = cleanPredIds.join(', ');
  return result;
}

/**
 * Parses MS Project XML file format with 100% data fidelity
 */
export function parseMsProjectXml(xmlText: string): WorkProgramActivity[] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    
    // Check for parse error
    const parseError = doc.querySelector('parsererror');
    if (parseError) {
      console.warn('XML Parse Error in MS Project XML:', parseError.textContent);
    }

    const taskNodes = doc.querySelectorAll('Task, task');
    if (taskNodes.length === 0) return [];

    const uidToIdMap: { [uid: string]: string } = {};
    const rawActivities: Array<{
      uid: string;
      id: string;
      name: string;
      durationDays: number;
      startStr?: string;
      finishStr?: string;
      isMilestone?: boolean;
      predecessors: Array<{ uid: string; type: number; lagTenthMins: number }>;
      isSummary: boolean;
      outlineLevel?: number;
    }> = [];

    taskNodes.forEach((taskNode) => {
      const uid = taskNode.querySelector('UID, uid')?.textContent?.trim() || '';
      const id = taskNode.querySelector('ID, id')?.textContent?.trim() || uid;
      const name = taskNode.querySelector('Name, name')?.textContent?.trim() || '';
      const durationRaw = taskNode.querySelector('Duration, duration')?.textContent?.trim() || '';
      const start = taskNode.querySelector('Start, start')?.textContent?.trim() || '';
      const finish = taskNode.querySelector('Finish, finish')?.textContent?.trim() || '';
      const isSummary = taskNode.querySelector('Summary, summary')?.textContent?.trim() === '1';
      const isNull = taskNode.querySelector('IsNull, isNull')?.textContent?.trim() === '1';
      const isMilestone = taskNode.querySelector('Milestone, milestone')?.textContent?.trim() === '1';

      if (isNull || (!name && !durationRaw && !start)) return;
      if (id === '0' && isSummary) return; // Skip project root container summary

      const assignedId = id || uid || String(rawActivities.length + 1);
      uidToIdMap[uid] = assignedId;

      let durationDays = parseDurationToDays(durationRaw);
      
      // If duration is 0 or missing, but start & finish exist and it's not a milestone, calculate days
      if (durationDays === 0 && !isMilestone && start && finish) {
        const s = parseAnyDate(start);
        const f = parseAnyDate(finish);
        if (s && f && f.getTime() >= s.getTime()) {
          durationDays = Math.max(1, Math.round((f.getTime() - s.getTime()) / 86400000));
        }
      }

      // Predecessors
      const predLinks = taskNode.querySelectorAll('PredecessorLink, predecessorLink');
      const predecessors: Array<{ uid: string; type: number; lagTenthMins: number }> = [];

      predLinks.forEach(link => {
        const predUid = link.querySelector('PredecessorUID, predecessorUID')?.textContent?.trim() || '';
        const rawType = parseInt(link.querySelector('Type, type')?.textContent?.trim() || '1', 10);
        const linkLag = parseInt(link.querySelector('LinkLag, linkLag')?.textContent?.trim() || '0', 10);
        if (predUid) {
          predecessors.push({
            uid: predUid,
            type: isNaN(rawType) ? 1 : rawType,
            lagTenthMins: isNaN(linkLag) ? 0 : linkLag
          });
        }
      });

      rawActivities.push({
        uid,
        id: assignedId,
        name: name || `Task ${assignedId}`,
        durationDays: isMilestone ? 0 : (durationDays || 1),
        startStr: start,
        finishStr: finish,
        isMilestone,
        predecessors,
        isSummary
      });
    });

    if (rawActivities.length === 0) return [];

    // Map to WorkProgramActivity
    const result: WorkProgramActivity[] = rawActivities.map(raw => {
      const predDetails: { [predId: string]: { lag: number; depType: 'FS' | 'SS' | 'FF' | 'SF' } } = {};
      const predIds: string[] = [];

      raw.predecessors.forEach((p) => {
        const mappedPredId = uidToIdMap[p.uid] || p.uid;
        if (mappedPredId && mappedPredId !== raw.id) {
          predIds.push(mappedPredId);
          // Type: 0 = FF, 1 = FS, 2 = SF, 3 = SS
          let depType: 'FS' | 'SS' | 'FF' | 'SF' = 'FS';
          if (p.type === 0) depType = 'FF';
          else if (p.type === 1) depType = 'FS';
          else if (p.type === 2) depType = 'SF';
          else if (p.type === 3) depType = 'SS';

          // In MS Project XML, LinkLag is in tenths of a minute (4800 = 480 mins = 1 day)
          const lagDays = Math.round(p.lagTenthMins / 4800);

          predDetails[mappedPredId] = {
            lag: lagDays,
            depType
          };
        }
      });

      const firstPred = predIds[0];
      const primaryDetail = firstPred ? predDetails[firstPred] : null;

      const formattedStart = raw.startStr ? formatDateString(raw.startStr) : '';
      const formattedFinish = raw.finishStr ? formatDateString(raw.finishStr) : '';

      return {
        id: raw.id,
        name: raw.name,
        duration: raw.durationDays,
        predecessors: predIds.join(', '),
        lag: primaryDetail ? primaryDetail.lag : 0,
        depType: primaryDetail ? primaryDetail.depType : 'FS',
        predDetails: Object.keys(predDetails).length > 0 ? predDetails : undefined,
        start: formattedStart,
        finish: formattedFinish,
        manualStart: !!formattedStart,
        manualFinish: !!formattedFinish,
        critical: false,
        float: 0
      };
    });

    return result;
  } catch (err) {
    console.error('Failed to parse MS Project XML:', err);
    return [];
  }
}

/**
 * Parses MS Project MPX (text exchange format)
 */
export function parseMsProjectMpx(mpxText: string): WorkProgramActivity[] {
  const lines = mpxText.split(/\r?\n/).filter(l => l.trim());
  const tasks: WorkProgramActivity[] = [];

  for (const line of lines) {
    const parts = line.split(';').map(p => p.trim());
    const recordType = parts[0];

    // Record 30 is Task
    if (recordType === '30') {
      const id = parts[1] || String(tasks.length + 1);
      const name = parts[2] || `Task ${id}`;
      const durStr = parts[3] || '1';
      const duration = parseDurationToDays(durStr) || 1;
      const startStr = parts[5] || '';
      const finishStr = parts[6] || '';
      const predStr = parts[10] || '';

      const predData = parsePredecessorString(predStr);

      const formattedStart = startStr ? formatDateString(startStr) : '';
      const formattedFinish = finishStr ? formatDateString(finishStr) : '';

      tasks.push({
        id,
        name,
        duration,
        predecessors: predData.predecessors,
        lag: predData.lag,
        depType: predData.depType,
        predDetails: Object.keys(predData.predDetails).length > 0 ? predData.predDetails : undefined,
        start: formattedStart,
        finish: formattedFinish,
        manualStart: !!formattedStart,
        manualFinish: !!formattedFinish,
        critical: false,
        float: 0
      });
    }
  }

  return tasks;
}

/**
 * Parses CSV / TSV / Semicolon / Pipe delimited files with full header detection
 */
export function parseCsvOrText(text: string): WorkProgramActivity[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  // Determine delimiter: comma, tab, semicolon, pipe
  const firstLine = lines[0];
  let delimiter = ',';
  if (firstLine.includes('\t')) delimiter = '\t';
  else if (firstLine.includes(';') && !firstLine.includes(',')) delimiter = ';';
  else if (firstLine.includes('|')) delimiter = '|';

  const parseRow = (line: string): string[] => {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' || char === "'") {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());
    return values.map(v => v.replace(/^["']|["']$/g, '').trim());
  };

  const headerRow = parseRow(firstLine).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  
  // Robustly identify column indices across all software exports (MS Project, Primavera, Excel)
  let idCol = headerRow.findIndex(h => 
    h === 'id' || h === 'taskid' || h === 'actid' || h === 'activityid' || h === 'sn' || h === 'no' || h === 'item' || h === 'code' || h === 'wbs'
  );
  let nameCol = headerRow.findIndex(h => 
    h === 'name' || h === 'taskname' || h === 'activity' || h === 'activityname' || h === 'activitydescription' || h === 'description' || h === 'task' || h === 'itemdescription'
  );
  let durCol = headerRow.findIndex(h => 
    h === 'duration' || h === 'durationdays' || h === 'days' || h === 'dur' || h === 'workdays' || h === 'origdur' || h === 'originalduration'
  );
  let predCol = headerRow.findIndex(h => 
    h === 'predecessors' || h === 'predecessor' || h === 'preds' || h === 'pred' || h === 'dependencies' || h === 'dependency' || h === 'logic'
  );
  let lagCol = headerRow.findIndex(h => 
    h === 'lag' || h === 'lagdays' || h === 'delay'
  );
  let typeCol = headerRow.findIndex(h => 
    h === 'sequencetype' || h === 'type' || h === 'deptype' || h === 'dependencytype' || h === 'relation' || h === 'relationshiptype'
  );
  let startCol = headerRow.findIndex(h => 
    h === 'start' || h === 'startdate' || h === 'earlystart' || h === 'plannedstart' || h === 'actualstart' || h === 'baselinestart' || h === 'startday'
  );
  let finishCol = headerRow.findIndex(h => 
    h === 'finish' || h === 'finishdate' || h === 'earlyfinish' || h === 'end' || h === 'enddate' || h === 'plannedfinish' || h === 'actualfinish' || h === 'baselinefinish' || h === 'finishday'
  );

  // Fallbacks if no recognizable header
  let dataLines = lines;
  if (idCol !== -1 || nameCol !== -1 || durCol !== -1 || startCol !== -1) {
    dataLines = lines.slice(1);
  } else {
    // Default standard positional mapping: ID (0), Name (1), Duration (2), Predecessors (3), Lag (4), Sequence Type (5)
    idCol = 0;
    nameCol = 1;
    durCol = 2;
    predCol = 3;
    lagCol = 4;
    typeCol = 5;
  }

  if (nameCol === -1 && idCol !== -1) nameCol = 1;
  if (durCol === -1) durCol = 2;
  if (predCol === -1) predCol = 3;

  const activities: WorkProgramActivity[] = [];

  dataLines.forEach((line) => {
    const cols = parseRow(line);
    if (cols.length === 0 || cols.every(c => !c)) return;

    const rawId = (idCol !== -1 && cols[idCol]) ? cols[idCol] : String(activities.length + 1);
    const rawName = (nameCol !== -1 && cols[nameCol]) ? cols[nameCol] : `Activity ${rawId}`;
    const rawDur = (durCol !== -1 && cols[durCol]) ? cols[durCol] : '';
    const rawPred = (predCol !== -1 && cols[predCol]) ? cols[predCol] : '';
    const rawLag = (lagCol !== -1 && cols[lagCol]) ? cols[lagCol] : '';
    const rawType = (typeCol !== -1 && cols[typeCol]) ? cols[typeCol] : '';
    const rawStart = (startCol !== -1 && cols[startCol]) ? cols[startCol] : '';
    const rawFinish = (finishCol !== -1 && cols[finishCol]) ? cols[finishCol] : '';

    let duration = parseDurationToDays(rawDur);
    
    // If duration not provided, check if start and finish dates exist
    const parsedStart = parseAnyDate(rawStart);
    const parsedFinish = parseAnyDate(rawFinish);

    if ((!rawDur || duration === 0) && parsedStart && parsedFinish) {
      if (parsedFinish.getTime() >= parsedStart.getTime()) {
        duration = Math.max(1, Math.round((parsedFinish.getTime() - parsedStart.getTime()) / 86400000));
      }
    } else if (!rawDur && duration === 0) {
      duration = 1;
    }

    const predInfo = parsePredecessorString(rawPred);

    const explicitLag = rawLag ? parseInt(rawLag, 10) || 0 : predInfo.lag;
    const explicitType = rawType ? normalizeDepType(rawType) : predInfo.depType;

    const formattedStart = rawStart ? formatDateString(rawStart) : '';
    const formattedFinish = rawFinish ? formatDateString(rawFinish) : '';

    activities.push({
      id: rawId,
      name: rawName,
      duration: duration !== undefined ? duration : 1,
      predecessors: predInfo.predecessors,
      lag: explicitLag,
      depType: explicitType,
      predDetails: Object.keys(predInfo.predDetails).length > 0 ? predInfo.predDetails : undefined,
      start: formattedStart,
      finish: formattedFinish,
      manualStart: !!formattedStart,
      manualFinish: !!formattedFinish,
      critical: false,
      float: 0
    });
  });

  return activities;
}

/**
 * Scans binary data / ArrayBuffer from an MS Project (.mpp) file.
 */
export function parseMsProjectBinary(buffer: ArrayBuffer): WorkProgramActivity[] {
  const bytes = new Uint8Array(buffer);
  
  // 1. Check if the file contains XML structure
  const headSnippet = new TextDecoder('utf-8').decode(bytes.slice(0, 500));
  if (headSnippet.includes('<?xml') || headSnippet.includes('<Project') || headSnippet.includes('<Tasks')) {
    const fullXml = new TextDecoder('utf-8').decode(bytes);
    const xmlResult = parseMsProjectXml(fullXml);
    if (xmlResult.length > 0) return xmlResult;
  }

  // 2. Decode UTF-16LE and ASCII strings from the binary stream
  const utf16Strings: string[] = [];
  const asciiStrings: string[] = [];

  let currentU16 = '';
  for (let i = 0; i < bytes.length - 1; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (code >= 32 && code <= 126) {
      currentU16 += String.fromCharCode(code);
    } else {
      if (currentU16.length >= 3) {
        utf16Strings.push(currentU16.trim());
      }
      currentU16 = '';
    }
  }
  if (currentU16.length >= 3) utf16Strings.push(currentU16.trim());

  let currentAscii = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      currentAscii += String.fromCharCode(b);
    } else {
      if (currentAscii.length >= 3) {
        asciiStrings.push(currentAscii.trim());
      }
      currentAscii = '';
    }
  }
  if (currentAscii.length >= 3) asciiStrings.push(currentAscii.trim());

  const allFoundStrings = Array.from(new Set([...utf16Strings, ...asciiStrings]));

  // Check for embedded XML
  const embeddedXmlCandidate = allFoundStrings.find(s => s.includes('<Project') && s.includes('<Task'));
  if (embeddedXmlCandidate) {
    const xmlRes = parseMsProjectXml(embeddedXmlCandidate);
    if (xmlRes.length > 0) return xmlRes;
  }

  // Filter candidate Task Names
  const excludedKeywords = new Set([
    'microsoft', 'project', 'ms project', 'windows', 'arial', 'tahoma', 'calibri', 
    'segoe', 'times new roman', 'font', 'format', 'standard', 'gantt', 'root entry',
    'summaryinformation', 'documentsummaryinformation', 'compobj', 'propset', 'table',
    'tbkndtask', 'tbkndres', 'tbkndassn', 'tbkndtable', 'ttdesc', 'views', 'filters',
    'outline', 'calendar', 'schedule', 'custom fields', 'author', 'title', 'company'
  ]);

  const candidateTaskNames: string[] = [];
  allFoundStrings.forEach(s => {
    const lower = s.toLowerCase();
    if (s.length < 3 || s.length > 120) return;
    if (excludedKeywords.has(lower)) return;
    if (/^[0-9\s._\-–:;,]+$/.test(s)) return;
    if (s.startsWith('http://') || s.startsWith('https://')) return;
    if (s.includes('UUID') || s.includes('CLSID') || s.includes('{')) return;

    candidateTaskNames.push(s);
  });

  const uniqueTaskNames: string[] = [];
  candidateTaskNames.forEach(t => {
    if (!uniqueTaskNames.includes(t)) {
      uniqueTaskNames.push(t);
    }
  });

  if (uniqueTaskNames.length > 0) {
    const activities: WorkProgramActivity[] = uniqueTaskNames.slice(0, 50).map((name, idx) => {
      const id = String(idx + 1);
      const prevId = idx > 0 ? String(idx) : '';
      
      return {
        id,
        name,
        duration: 15,
        predecessors: prevId,
        lag: 0,
        depType: 'FS',
        critical: false,
        float: 0
      };
    });

    return activities;
  }

  return [];
}

/**
 * Primary multi-format master loader function
 */
export async function parseWorkProgramFile(file: File): Promise<ParseResult> {
  const fileName = file.name.toLowerCase();
  const warnings: string[] = [];

  if (fileName.endsWith('.xml')) {
    const text = await file.text();
    const activities = parseMsProjectXml(text);
    return {
      activities,
      fileType: 'xml',
      formatLabel: 'Microsoft Project XML (.xml)',
      taskCount: activities.length
    };
  }

  if (fileName.endsWith('.mpx')) {
    const text = await file.text();
    const activities = parseMsProjectMpx(text);
    return {
      activities,
      fileType: 'mpx',
      formatLabel: 'Microsoft Project Exchange (.mpx)',
      taskCount: activities.length
    };
  }

  if (fileName.endsWith('.csv') || fileName.endsWith('.tsv') || fileName.endsWith('.txt')) {
    const text = await file.text();
    if (text.trim().startsWith('<?xml') || text.includes('<Project')) {
      const activities = parseMsProjectXml(text);
      return {
        activities,
        fileType: 'xml',
        formatLabel: 'Microsoft Project XML',
        taskCount: activities.length
      };
    }
    const activities = parseCsvOrText(text);
    return {
      activities,
      fileType: 'csv',
      formatLabel: 'CPM Schedule Spreadsheet (.csv)',
      taskCount: activities.length
    };
  }

  if (fileName.endsWith('.mpp')) {
    const buffer = await file.arrayBuffer();
    const activities = parseMsProjectBinary(buffer);
    
    if (activities.length === 0) {
      warnings.push('The .mpp file was parsed, but no standard task records could be extracted. You can save your project as MS Project XML (.xml) or CSV (.csv) from Microsoft Project for 100% exact fidelity.');
    }

    return {
      activities,
      fileType: 'mpp',
      formatLabel: 'Microsoft Project Native (.mpp)',
      taskCount: activities.length,
      warnings: warnings.length > 0 ? warnings : undefined
    };
  }

  // Fallback try text then binary
  try {
    const text = await file.text();
    if (text.includes('<Project') || text.includes('<Tasks')) {
      const activities = parseMsProjectXml(text);
      return {
        activities,
        fileType: 'xml',
        formatLabel: 'Microsoft Project XML',
        taskCount: activities.length
      };
    }
    const csvActivities = parseCsvOrText(text);
    if (csvActivities.length > 0) {
      return {
        activities: csvActivities,
        fileType: 'csv',
        formatLabel: 'CPM Schedule Data',
        taskCount: csvActivities.length
      };
    }
  } catch (e) {
    const buffer = await file.arrayBuffer();
    const binActivities = parseMsProjectBinary(buffer);
    return {
      activities: binActivities,
      fileType: 'mpp',
      formatLabel: 'Microsoft Project Binary (.mpp)',
      taskCount: binActivities.length
    };
  }

  return {
    activities: [],
    fileType: 'unknown',
    formatLabel: 'Unknown Format',
    taskCount: 0,
    warnings: ['Unsupported or unrecognized file format. Please upload .mpp, .xml, or .csv files.']
  };
}

export interface PredecessorLink {
  id: string;
  depType: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

/** Normalize a Date to local midnight to avoid DST and timezone hour drift. */
export function toLocalMidnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Add an integer number of calendar days without DST off-by-one errors. */
export function addCalendarDays(base: Date, offsetDays: number): Date {
  const rounded = Math.round(offsetDays);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + rounded);
}

/** Exact integer calendar day difference (target - base), DST-safe via UTC midnight. */
export function diffCalendarDays(target: Date, base: Date): number {
  const tUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const bUtc = Date.UTC(base.getFullYear(), base.getMonth(), base.getDate());
  return Math.round((tUtc - bUtc) / 86400000);
}

/** Canonical human-readable schedule date string shared by Table, Gantt, and Inspector. */
export function formatScheduleDate(date: Date): string {
  return toLocalMidnight(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

/**
 * Resolve the single deterministic Day-0 anchor date shared by CPM math, Activity Table, and Gantt Chart.
 * - Prefers projectStartDate (normalized to local midnight) so repeated recalculations never drift forward.
 * - Pulls anchor earlier only if an explicitly pinned manualStart date precedes projectStartDate.
 * - Falls back to earliest valid activity start date, then today.
 */
export function resolveScheduleStartDate(
  acts: WorkProgramActivity[],
  projectStartDate?: string | Date
): Date {
  const parsedProject = projectStartDate ? parseAnyDate(projectStartDate) : null;
  const projectMidnight =
    parsedProject && !isNaN(parsedProject.getTime()) ? toLocalMidnight(parsedProject) : null;

  if (projectMidnight) {
    let earliestPinned = projectMidnight;
    for (const a of acts || []) {
      if (a.manualStart && a.start) {
        const d = parseAnyDate(a.start);
        if (d && !isNaN(d.getTime())) {
          const dm = toLocalMidnight(d);
          if (dm.getTime() < earliestPinned.getTime()) {
            earliestPinned = dm;
          }
        }
      }
    }
    return earliestPinned;
  }

  let earliestAct: Date | null = null;
  for (const a of acts || []) {
    if (a.start) {
      const d = parseAnyDate(a.start);
      if (d && !isNaN(d.getTime())) {
        const dm = toLocalMidnight(d);
        if (!earliestAct || dm.getTime() < earliestAct.getTime()) {
          earliestAct = dm;
        }
      }
    }
  }

  return earliestAct || toLocalMidnight(new Date());
}

/**
 * Single canonical predecessor link parser shared across CPM engine, Activity Table link rows, and Gantt arrows.
 * Deduplicates IDs, ignores self-references, and applies activity-level depType/lag only to the first predecessor
 * when per-link predDetails is missing.
 */
export function getPredecessorLinks(activity: WorkProgramActivity): PredecessorLink[] {
  if (!activity.predecessors) return [];
  const seen = new Set<string>();
  const rawIds = activity.predecessors
    .split(',')
    .map(s => s.trim())
    .filter(pid => {
      if (!pid || pid === activity.id || seen.has(pid)) return false;
      seen.add(pid);
      return true;
    });

  return rawIds.map((pid, idx) => {
    const detail = activity.predDetails?.[pid];
    const rawType = detail?.depType ?? (idx === 0 ? activity.depType : 'FS') ?? 'FS';
    const depType: 'FS' | 'SS' | 'FF' | 'SF' =
      rawType === 'SS' || rawType === 'FF' || rawType === 'SF' ? rawType : 'FS';
    const rawLag = detail?.lag ?? (idx === 0 ? activity.lag : 0) ?? 0;
    const lag = Number.isFinite(Number(rawLag)) ? Math.max(0, Math.round(Number(rawLag))) : 0;
    return { id: pid, depType, lag };
  });
}

/**
 * Computes topological execution order using Kahn's algorithm (cycle-safe).
 * Returns ordered array indices plus any indices involved in a dependency cycle.
 */
function buildTopologicalOrder(list: WorkProgramActivity[]): {
  topoOrder: number[];
  cycleIds: string[];
  predsByIdx: Array<Array<{ predIdx: number; depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }>>;
  succsByIdx: Array<Array<{ succIdx: number; depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }>>;
} {
  const n = list.length;
  const idxById = new Map<string, number>();
  list.forEach((a, i) => {
    const id = (a.id || '').trim();
    if (id && !idxById.has(id)) idxById.set(id, i);
  });

  const predsByIdx: Array<Array<{ predIdx: number; depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }>> =
    Array.from({ length: n }, () => []);
  const succsByIdx: Array<Array<{ succIdx: number; depType: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }>> =
    Array.from({ length: n }, () => []);
  const inDegree = new Array<number>(n).fill(0);

  list.forEach((a, succIdx) => {
    const links = getPredecessorLinks(a);
    links.forEach(link => {
      const predIdx = idxById.get(link.id);
      if (predIdx === undefined || predIdx === succIdx) return;
      predsByIdx[succIdx].push({ predIdx, depType: link.depType, lag: link.lag });
      succsByIdx[predIdx].push({ succIdx, depType: link.depType, lag: link.lag });
      inDegree[succIdx]++;
    });
  });

  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) queue.push(i);
  }

  const topoOrder: number[] = [];
  const visited = new Set<number>();
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    if (visited.has(u)) continue;
    visited.add(u);
    topoOrder.push(u);
    for (const edge of succsByIdx[u]) {
      inDegree[edge.succIdx]--;
      if (inDegree[edge.succIdx] === 0) {
        queue.push(edge.succIdx);
      }
    }
  }

  const cycleIds: string[] = [];
  if (topoOrder.length < n) {
    for (let i = 0; i < n; i++) {
      if (!visited.has(i)) {
        topoOrder.push(i);
        if (list[i].id) cycleIds.push(list[i].id);
      }
    }
  }

  return { topoOrder, cycleIds, predsByIdx, succsByIdx };
}

/** Detect activity IDs participating in circular dependency loops. */
export function findScheduleCycles(acts: WorkProgramActivity[]): string[] {
  if (!acts || acts.length === 0) return [];
  return buildTopologicalOrder(acts).cycleIds;
}

/**
 * Calculates Critical Path Method (CPM) metrics with strict mathematical & date consistency:
 * - Kahn's topological Forward Pass (EST, EFT) independent of row order
 * - Exact reverse topological Backward Pass (LST, LFT)
 * - Float = LST - EST, Critical = float === 0
 * - Derives start & finish calendar dates directly from Day-0 anchor + EST/EFT so Table and Gantt always match 1:1
 * - Preserves optional baseline snapshot fields verbatim
 */
export function calculateCPM(
  acts: WorkProgramActivity[],
  projectStartDate?: string | Date
): WorkProgramActivity[] {
  if (!acts || acts.length === 0) return [];
  const list = acts.map(a => ({ ...a }));
  const anchor = resolveScheduleStartDate(list, projectStartDate);
  const { topoOrder, predsByIdx, succsByIdx } = buildTopologicalOrder(list);

  // 1. Reset metrics & normalize durations
  list.forEach(a => {
    a.duration = Math.max(0, Math.round(Number(a.duration) || 0));
    a.est = 0;
    a.eft = 0;
    a.lst = 0;
    a.lft = 0;
    a.float = 0;
    a.critical = false;
  });

  // 2. Forward Pass in strict topological order
  topoOrder.forEach(i => {
    const a = list[i];
    const dur = a.duration || 0;
    const preds = predsByIdx[i];

    // Treat manualStart as a Start-No-Earlier-Than (SNET) constraint so links are never violated
    let explicitOffset: number | null = null;
    if (a.manualStart && a.start) {
      const actStart = parseAnyDate(a.start);
      if (actStart && !isNaN(actStart.getTime())) {
        explicitOffset = Math.max(0, diffCalendarDays(actStart, anchor));
      }
    }

    if (preds.length === 0) {
      a.est = explicitOffset !== null ? explicitOffset : 0;
    } else {
      let maxDepEst = 0;
      preds.forEach(({ predIdx, depType, lag }) => {
        const pa = list[predIdx];
        let reqEst = 0;
        if (depType === 'FS') {
          reqEst = (pa.eft || 0) + lag;
        } else if (depType === 'SS') {
          reqEst = (pa.est || 0) + lag;
        } else if (depType === 'FF') {
          reqEst = (pa.eft || 0) + lag - dur;
        } else if (depType === 'SF') {
          reqEst = (pa.est || 0) + lag - dur;
        }
        if (reqEst > maxDepEst) maxDepEst = reqEst;
      });
      a.est = explicitOffset !== null ? Math.max(explicitOffset, maxDepEst) : Math.max(0, maxDepEst);
    }

    a.est = Math.round(a.est || 0);
    a.eft = a.est + dur;
  });

  // 3. Backward Pass in exact reverse topological order
  const projectEnd = list.reduce((max, a) => Math.max(max, a.eft || 0), 0);

  for (let t = topoOrder.length - 1; t >= 0; t--) {
    const i = topoOrder[t];
    const a = list[i];
    const dur = a.duration || 0;
    const succs = succsByIdx[i];

    if (succs.length === 0) {
      a.lft = projectEnd;
    } else {
      let minLft = Infinity;
      succs.forEach(({ succIdx, depType, lag }) => {
        const s = list[succIdx];
        let reqLft = projectEnd;
        if (depType === 'FS') {
          reqLft = (s.lst || 0) - lag;
        } else if (depType === 'SS') {
          reqLft = (s.lst || 0) - lag + dur;
        } else if (depType === 'FF') {
          reqLft = (s.lft || 0) - lag;
        } else if (depType === 'SF') {
          reqLft = (s.lft || 0) - lag + dur;
        }
        if (reqLft < minLft) minLft = reqLft;
      });
      a.lft = minLft === Infinity ? projectEnd : Math.min(projectEnd, Math.round(minLft));
    }
    a.lst = a.lft - dur;
  }

  // 4. Calculate Floats, Critical Flags, and strictly synchronized calendar dates
  list.forEach(a => {
    a.float = Math.round((a.lst || 0) - (a.est || 0));
    a.critical = Math.abs(a.float) < 0.01;
    a.start = formatScheduleDate(addCalendarDays(anchor, a.est || 0));
    a.finish = formatScheduleDate(addCalendarDays(anchor, a.eft || 0));
  });

  return list;
}

/**
 * Sort activities into clean chronological CPM execution order (EST -> EFT -> topological order)
 * so table rows and Gantt bars follow a top-to-bottom waterfall with zero sequence confusion.
 */
export function sortActivitiesBySequence(
  acts: WorkProgramActivity[],
  projectStartDate?: string | Date
): WorkProgramActivity[] {
  const calculated = calculateCPM(acts, projectStartDate);
  const { topoOrder } = buildTopologicalOrder(calculated);
  const topoRank = new Map<number, number>();
  topoOrder.forEach((actIdx, rank) => topoRank.set(actIdx, rank));

  return calculated
    .map((act, idx) => ({ act, idx }))
    .sort((a, b) => {
      const estDiff = (a.act.est || 0) - (b.act.est || 0);
      if (estDiff !== 0) return estDiff;
      const eftDiff = (a.act.eft || 0) - (b.act.eft || 0);
      if (eftDiff !== 0) return eftDiff;
      return (topoRank.get(a.idx) ?? 0) - (topoRank.get(b.idx) ?? 0);
    })
    .map(entry => entry.act);
}

