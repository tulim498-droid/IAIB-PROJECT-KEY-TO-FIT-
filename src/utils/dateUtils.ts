/**
 * Local-calendar YYYY-MM-DD date utilities.
 * Uses local year/month/day components rather than UTC timestamps to avoid timezone off-by-one shifts.
 */

export function formatLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayLocalISO(): string {
  return formatLocalDateISO(new Date());
}

export function parseLocalDateISO(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return null;
  }
  const [y, m, d] = iso.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function isValidISODate(iso: string): boolean {
  return parseLocalDateISO(iso) !== null;
}

export function addDaysISO(iso: string, deltaDays: number): string {
  const parsed = parseLocalDateISO(iso);
  if (!parsed) {
    return getTodayLocalISO();
  }
  parsed.setDate(parsed.getDate() + deltaDays);
  return formatLocalDateISO(parsed);
}

export function getLast7DaysRange(todayISO: string = getTodayLocalISO()): {
  startISO: string;
  endISO: string;
  dates: string[];
} {
  const dates: string[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    dates.push(addDaysISO(todayISO, offset));
  }
  return {
    startISO: dates[0],
    endISO: dates[dates.length - 1],
    dates,
  };
}

export function formatDisplayDate(iso: string): string {
  const parsed = parseLocalDateISO(iso);
  if (!parsed) return iso;
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortWeekday(iso: string): { shortDay: string; dayNumber: string } {
  const parsed = parseLocalDateISO(iso);
  if (!parsed) return { shortDay: '', dayNumber: '' };
  return {
    shortDay: parsed.toLocaleDateString(undefined, { weekday: 'short' }),
    dayNumber: String(parsed.getDate()),
  };
}
