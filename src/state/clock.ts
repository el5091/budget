import { DAY_MS, monthOf, parseDate, toIsoDate } from '../lib/dates.ts';
import type { IsoDate } from '../model/types.ts';

const start = toIsoDate(new Date());
/** Today, and the month being looked at. */
export const clock = { today: start, month: monthOf(start) };

/** Catches up after midnight. Returns the day it was before, or null if nothing changed. */
export function refreshClock(): IsoDate | null {
  const today = toIsoDate(new Date());
  if (today === clock.today) {
    return null;
  }
  const before = clock.today;
  clock.today = today;
  if (clock.month === monthOf(before)) {
    clock.month = monthOf(today);
  }
  return before;
}

export const isThisMonth = () => clock.month === monthOf(clock.today);
export const inViewedMonth = (date: IsoDate | undefined) => !!date && monthOf(date) === clock.month;
export const daysSince = (date: IsoDate) =>
  Math.round((parseDate(clock.today).getTime() - parseDate(date).getTime()) / DAY_MS);
