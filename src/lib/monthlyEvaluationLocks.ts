import { KpiMonthlyRecord, User, isMasterAdminOnly } from '../types';

const MONTH_ABBRS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_NAME_TO_NUM: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

/**
 * Strictly true ONLY for Master Admin (root admin / master_admin role).
 * Excludes directorate_admin, cpm_admin, pmo_admin, and all other roles.
 */
export function isStrictMasterAdmin(user?: User | null): boolean {
  return isMasterAdminOnly(user);
}

/**
 * Strictly true ONLY for Directorate Admin users.
 * Explicitly excludes Master Admin, CPM Admin, PMO Admin, ERA Approver, ERA Editor, and Viewers.
 */
export function isStrictDirectorateAdmin(user?: User | null): boolean {
  if (!user) return false;
  if (isStrictMasterAdmin(user)) return false;
  const roleStr = (user.role || '').toLowerCase().trim();
  return (
    roleStr === 'directorate_admin' ||
    roleStr === 'directorate admin' ||
    roleStr.includes('directorate')
  );
}

/**
 * Normalizes month representations such as "2026-11", "Nov-26", "Sep '24",
 * "November 2026", "Nov 2026", "Nov. 2026", or ISO date strings to "YYYY-MM".
 */
export function normalizeMonthToYYYYMM(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;

  // YYYY-MM or YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?/.exec(trimmed);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthNum = Math.min(12, Math.max(1, parseInt(isoMatch[2], 10)));
    return `${year}-${String(monthNum).padStart(2, '0')}`;
  }

  // Mon-YY or Mon 'YY or Month YYYY or Mon YYYY or Nov. 2026
  const textMatch = /^([a-zA-Z]+)\.?\s*[-\s',]+\s*(?:'?)(\d{2,4})$/.exec(trimmed);
  if (textMatch) {
    const mKey = textMatch[1].toLowerCase();
    const mNum = MONTH_NAME_TO_NUM[mKey];
    if (mNum) {
      const yRaw = textMatch[2];
      const fullYear = yRaw.length === 2 ? `20${yRaw}` : yRaw;
      return `${fullYear}-${mNum}`;
    }
  }

  // YYYY/MM
  const slashMatch = /^(\d{4})\/(\d{1,2})$/.exec(trimmed);
  if (slashMatch) {
    const monthNum = Math.min(12, Math.max(1, parseInt(slashMatch[2], 10)));
    return `${slashMatch[1]}-${String(monthNum).padStart(2, '0')}`;
  }

  // Embedded month + year (e.g., "November 2026 (Nov-26)", "Nov '26 • Q2", "Sep. 2026")
  const embeddedMatch = /\b([a-zA-Z]+)\.?\s*[-\s',]+\s*(?:'?)(\d{2,4})\b/.exec(trimmed);
  if (embeddedMatch) {
    const mKey = embeddedMatch[1].toLowerCase();
    const mNum = MONTH_NAME_TO_NUM[mKey];
    if (mNum) {
      const yRaw = embeddedMatch[2];
      const fullYear = yRaw.length === 2 ? `20${yRaw}` : yRaw;
      return `${fullYear}-${mNum}`;
    }
  }

  return null;
}

/**
 * Formats "2026-11" -> "Nov-26". Falls back to original string if not YYYY-MM.
 */
export function formatYYYYMMToMonYy(ym: string): string {
  const norm = normalizeMonthToYYYYMM(ym) || ym;
  const m = /^(\d{4})-(\d{2})$/.exec(norm);
  if (!m) return ym;
  const monthIdx = Math.min(11, Math.max(0, parseInt(m[2], 10) - 1));
  return `${MONTH_ABBRS[monthIdx]}-${m[1].slice(-2)}`;
}

/**
 * Formats "2026-11" -> "November 2026". Falls back to original string if not YYYY-MM.
 */
export function formatYYYYMMToMonthName(ym: string): string {
  const norm = normalizeMonthToYYYYMM(ym) || ym;
  const m = /^(\d{4})-(\d{2})$/.exec(norm);
  if (!m) return ym;
  const monthIdx = Math.min(11, Math.max(0, parseInt(m[2], 10) - 1));
  return `${MONTH_FULL_NAMES[monthIdx]} ${m[1]}`;
}

/**
 * Determines whether a KPI evaluation month is locked.
 * A KPI evaluation remains open for evaluation until Directorate Admin explicitly
 * approves and locks that specific month (and reopens if Master Admin unlocks it).
 */
export function isKpiMonthLocked(
  record?: KpiMonthlyRecord | null,
  _monthPastDeadline: boolean = false
): boolean {
  if (!record) return false;
  if (record.unlockedOverride) return false;
  return Boolean(record.isLocked || record.approvedByDirectorate);
}
