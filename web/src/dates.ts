/**
 * Calendar dates as whole days since 1 January 1970, so that time zones and daylight
 * saving can never move a treatment day.
 */
export type Day = number;

const MS_PER_DAY = 86_400_000;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const SATURDAY = 5;
export const SUNDAY = 6;

/** 0 is Monday, as in Python. */
export const weekday = (day: Day): number => (((day + 3) % 7) + 7) % 7;

/** Reads YYYY-MM-DD. Null when it is not a real date. */
export function parseDay(text: string): Day | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  const day = time / MS_PER_DAY;
  return toIso(day) === text ? day : null;
}

export const toIso = (day: Day): string => new Date(day * MS_PER_DAY).toISOString().slice(0, 10);

/** For example "Mon 05 Jan 2026". */
export function formatDay(day: Day): string {
  const [year, month, date] = toIso(day).split("-");
  return `${WEEKDAYS[weekday(day)]} ${date} ${MONTHS[Number(month) - 1]} ${year}`;
}

/** Today in the user's own time zone. */
export function today(now = new Date()): Day {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY;
}
