export function isBondRecoveredOrReturned(status?: string | null): boolean {
  if (!status) return false;
  const s = String(status).trim().toLowerCase();
  return (
    s === 'recovered' ||
    s === 'returned' ||
    s.includes('recovered') ||
    s.includes('returned') ||
    s.includes('amortized')
  );
}

export function isBondValidOrRecovered(status?: string | null): boolean {
  if (!status) return false;
  const s = String(status).trim().toLowerCase();
  return s === 'valid' || isBondRecoveredOrReturned(s);
}

export function isBondNeutralStatus(status?: string | null): boolean {
  if (!status) return false;
  const s = String(status).trim().toLowerCase();
  return s === 'n/a' || isBondRecoveredOrReturned(s);
}

export function getBondEvaluation(
  bond: { status?: string | null; expireDate?: string | null },
  warningDays = 45,
  now = new Date()
): {
  isRecoveredOrReturned: boolean;
  isNA: boolean;
  isExpired: boolean;
  isExpiringSoon: boolean;
  hasWarning: boolean;
  daysLeft: number | null;
} {
  const s = String(bond?.status || '').trim().toLowerCase();
  const isRecoveredOrReturned = isBondRecoveredOrReturned(bond?.status);
  const isNA = s === 'n/a';

  if (isRecoveredOrReturned || isNA) {
    return {
      isRecoveredOrReturned,
      isNA,
      isExpired: false,
      isExpiringSoon: false,
      hasWarning: false,
      daysLeft: null,
    };
  }

  const exp = bond?.expireDate ? new Date(bond.expireDate) : null;
  const expTime = exp ? exp.getTime() : NaN;
  const isValidDate = !isNaN(expTime);
  const nowTime = now.getTime();
  const daysLeft = isValidDate ? Math.ceil((expTime - nowTime) / 86_400_000) : null;

  const isExpired = s === 'expired' || !isValidDate || expTime < nowTime;
  const isExpiringSoon = !isExpired && isValidDate && expTime - nowTime < warningDays * 86_400_000;

  return {
    isRecoveredOrReturned: false,
    isNA: false,
    isExpired,
    isExpiringSoon,
    hasWarning: isExpired || isExpiringSoon,
    daysLeft,
  };
}
