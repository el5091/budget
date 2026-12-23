import { parseDate, toIsoDate } from '../lib/dates.ts';

export const clock = {
  now: new Date(),
  today: toIsoDate(new Date()),
  month: toIsoDate(new Date()).slice(0, 7),
};

export const daysSince = (d) => Math.round((parseDate(clock.today) - parseDate(d)) / 864e5);

/* derived */
export const inViewedMonth = (d) => d && d.slice(0, 7) === clock.month;
