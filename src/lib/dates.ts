import type { IsoDate, IsoMonth } from '../model/types.ts';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_MS = 86_400_000;

const padTwo = (n: number) => String(n).padStart(2, '0');

/* Dates are kept as "2026-01-31" in the person's own time zone, so they sort and compare as text. */
export const toIsoDate = (d: Date): IsoDate =>
  `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}`;
export function parseDate(date: IsoDate): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day);
}
export function addDays(date: IsoDate, days: number): IsoDate {
  const d = parseDate(date);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}
/** Days from one date to another; below zero when the second is earlier. */
export const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS);
export const isIsoDate = (value: unknown): value is IsoDate =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && toIsoDate(parseDate(value)) === value;

export const monthOf = (date: IsoDate): IsoMonth => date.slice(0, 7);
export const yearOf = (date: IsoDate) => date.slice(0, 4);
export const dayOf = (date: IsoDate) => Number(date.slice(8));
export const compactDate = (date: IsoDate) => date.replace(/-/g, '');

export function addMonths(month: IsoMonth, count: number): IsoMonth {
  return monthOf(toIsoDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + count, 1)));
}
export const monthEnd = (month: IsoMonth): IsoDate => addDays(`${addMonths(month, 1)}-01`, -1);

export const monthName = (date: IsoDate | IsoMonth) => MONTHS[Number(date.slice(5, 7)) - 1]!;
export const shortDate = (date: IsoDate | null | undefined) =>
  date ? `${monthName(date)} ${dayOf(date)}` : '';
export const longDate = (date: IsoDate) =>
  `${WEEKDAYS[parseDate(date).getDay()]}, ${shortDate(date)}, ${yearOf(date)}`;
