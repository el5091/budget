import { DAY_MS, parseDate, toIsoDate } from '../lib/dates.ts';
import type { IsoDate } from '../model/types.ts';

const start = toIsoDate(new Date());
/** Today, and any day of the budget being looked at (see model/period.ts for which days belong to it). */
export const clock = { today: start, viewed: start };

/** Catches up after midnight. Returns the day it was before, or null if nothing changed. */
export function refreshClock(): IsoDate | null {
  const today = toIsoDate(new Date());
  if (today === clock.today) {
    return null;
  }
  const before = clock.today;
  clock.today = today;
  if (clock.viewed === before) {
    clock.viewed = today;
  }
  return before;
}

export const daysSince = (date: IsoDate) =>
  Math.round((parseDate(clock.today).getTime() - parseDate(date).getTime()) / DAY_MS);
