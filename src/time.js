// Thailand is always UTC+7 (no daylight saving), so plain arithmetic is safe.
const OFFSET = 7 * 3_600_000;
const DAY = 86_400_000;

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const year = Number(s.slice(0, 4));
  if (year < 1900 || year > 2200) return false; // catches Buddhist years such as 2569
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const isValidTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

const dayMs = (date) => Date.parse(`${date}T00:00:00Z`);
export const addDays = (date, n) => new Date(dayMs(date) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((dayMs(to) - dayMs(from)) / DAY);

export const toUtcMs = (date, time = '00:00') => Date.parse(`${date}T${time}:00Z`) - OFFSET;
export function toBangkok(ms) {
  const iso = new Date(ms + OFFSET).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
