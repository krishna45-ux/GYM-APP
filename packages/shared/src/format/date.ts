const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function parseIsoDateParts(isoDate: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date "${isoDate}".`);
  }
  return { year, month, day };
}

export function isValidIsoDate(value: string): boolean {
  try {
    parseIsoDateParts(value);
    return true;
  } catch {
    return false;
  }
}

export function toIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new Error(`days must be an integer, got ${days}`);
  }
  const { year, month, day } = parseIsoDateParts(isoDate);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return toIsoDateUtc(utc);
}

/**
 * Returns integer days (toIsoDate - fromIsoDate).
 * Positive when toIsoDate is after fromIsoDate.
 */
export function diffDays(fromIsoDate: string, toIsoDate: string): number {
  const from = parseIsoDateParts(fromIsoDate);
  const to = parseIsoDateParts(toIsoDate);
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Strict inclusive membership expiry:
 * Joining 2026-01-01 with duration 30 days -> 2026-01-30.
 */
export function calculateInclusiveExpiry(
  startDate: string,
  durationDays: number
): string {
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error(`durationDays must be >= 1, got ${durationDays}`);
  }
  return addDays(startDate, durationDays - 1);
}

export function getNextContinuousStart(previousExpiryDate: string): string {
  return addDays(previousExpiryDate, 1);
}

export function getTodayInTimezone(timeZone = "Asia/Kolkata"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function getYearMonth(isoDate: string): string {
  parseIsoDateParts(isoDate);
  return isoDate.slice(0, 7);
}

export function getMonthRange(yearMonth: string): {
  start: string;
  end: string;
} {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    throw new Error(`Invalid yearMonth "${yearMonth}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in "${yearMonth}".`);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${yearMonth}-01`,
    end: `${yearMonth}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    throw new Error(`Invalid yearMonth "${yearMonth}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatDateDisplay(isoDate: string): string {
  const { year, month, day } = parseIsoDateParts(isoDate);
  const mon = MONTH_NAMES[month - 1];
  return `${String(day).padStart(2, "0")} ${mon} ${year}`;
}

export function formatMonthDisplay(yearMonth: string): string {
  const { start } = getMonthRange(yearMonth);
  const { year, month } = parseIsoDateParts(start);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}
