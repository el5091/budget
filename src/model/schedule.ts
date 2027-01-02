import {
  DAY_MS,
  addDays,
  addMonths,
  compactDate,
  dayOf,
  monthEnd,
  monthOf,
  parseDate,
  toIsoDate,
} from '../lib/dates.ts';
import { optionHtml } from '../lib/dom.ts';
import type { Frequency, IsoDate, Repeating } from './types.ts';

export const FREQUENCIES: Record<Frequency, { name: string; perMonth: number }> = {
  weekly: { name: 'Every week', perMonth: 52 / 12 },
  biweekly: { name: 'Every 2 weeks', perMonth: 26 / 12 },
  semi: { name: '1st & 15th', perMonth: 2 },
  monthly: { name: 'Every month', perMonth: 1 },
};
export const FREQUENCY_KEYS = Object.keys(FREQUENCIES) as Frequency[];

export const frequencyOptions = (selected?: string) =>
  FREQUENCY_KEYS.map((f) => optionHtml(f, FREQUENCIES[f].name, f === selected)).join('');

type Schedule = Pick<Repeating, 'freq' | 'start' | 'day' | 'last'>;

/** The first scheduled date after `after`. */
export function nextDateAfter(rule: Schedule, after: IsoDate): IsoDate | null {
  const from = parseDate(after);
  if (rule.freq === 'weekly' || rule.freq === 'biweekly') {
    const start = parseDate(rule.start);
    if (start > from) {
      return rule.start;
    }
    const step = rule.freq === 'weekly' ? 7 : 14;
    const daysSinceStart = Math.round((from.getTime() - start.getTime()) / DAY_MS);
    return addDays(rule.start, (Math.floor(daysSinceStart / step) + 1) * step);
  }
  for (let ahead = 0; ahead < 3; ahead++) {
    const year = from.getFullYear();
    const month = from.getMonth() + ahead;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (const day of rule.freq === 'semi' ? [1, 15] : [Math.min(rule.day || 1, daysInMonth)]) {
      const date = new Date(year, month, day);
      if (date > from) {
        return toIsoDate(date);
      }
    }
  }
  return null;
}

/** Every scheduled date in a range, also from before the rule began. */
export function scheduledBetween(rule: Schedule, from: IsoDate, to: IsoDate): IsoDate[] {
  const step = { weekly: 7, biweekly: 14, semi: 0, monthly: 0 }[rule.freq];
  const daysBefore = (parseDate(rule.start).getTime() - parseDate(from).getTime()) / DAY_MS;
  const back = step && daysBefore > 0 ? Math.ceil(daysBefore / step + 1) * step : 0;
  const pattern = { ...rule, start: addDays(rule.start, -back) };
  const dates: IsoDate[] = [];
  for (let d = nextDateAfter(pattern, addDays(from, -1)); d && d <= to; d = nextDateAfter(pattern, d)) {
    dates.push(d);
  }
  return dates;
}

/** The scheduled date before one. */
export function previousDate({ freq, day }: Pick<Schedule, 'freq' | 'day'>, date: IsoDate): IsoDate {
  if (freq === 'weekly' || freq === 'biweekly') {
    return addDays(date, freq === 'weekly' ? -7 : -14);
  }
  const month = monthOf(date);
  if (freq === 'semi') {
    return dayOf(date) >= 15 ? `${month}-01` : `${addMonths(month, -1)}-15`;
  }
  const end = monthEnd(addMonths(month, -1));
  return `${monthOf(end)}-${String(Math.min(day || dayOf(date), dayOf(end))).padStart(2, '0')}`;
}

/** The same on every device, so logging one twice cannot count it twice. */
export const entryIdFor = (rule: Pick<Repeating, 'id'>, scheduled: IsoDate) =>
  `r${rule.id}_${compactDate(scheduled)}`;

/** The scheduled date in the id of a logged entry. One moved or paid late keeps it. */
export function scheduledFor({ id, date }: { id: string; date: IsoDate }): IsoDate {
  const [, year, month, day] = /_(\d{4})(\d\d)(\d\d)$/.exec(id) ?? [];
  return year ? `${year}-${month}-${day}` : date;
}

/** The last date already dealt with, or the day before the start. */
export const lastHandled = (rule: Schedule) => rule.last || addDays(rule.start, -1);
export const nextDate = (rule: Schedule) => nextDateAfter(rule, lastHandled(rule));

const FIXED_HOLIDAYS = ['01-01', '06-19', '07-04', '11-11', '12-25'];
const [MONDAY, THURSDAY] = [1, 4];
/** Month, weekday, and which one of the month; -1 is the last. */
const FLOATING_HOLIDAYS: [month: number, weekday: number, nth: number][] = [
  [1, MONDAY, 3], // Martin Luther King Jr. Day
  [2, MONDAY, 3], // Presidents' Day
  [5, MONDAY, -1], // Memorial Day
  [9, MONDAY, 1], // Labor Day
  [10, MONDAY, 2], // Columbus Day
  [11, THURSDAY, 4], // Thanksgiving
];

export const isWeekend = (date: IsoDate) => [0, 6].includes(parseDate(date).getDay());

/** US banks closed. A Saturday holiday is not moved; a Sunday one is observed on Monday. */
export function isBankClosed(date: IsoDate): boolean {
  const isFixed = (d: IsoDate) => FIXED_HOLIDAYS.includes(d.slice(5));
  const d = parseDate(date);
  if (isWeekend(date) || isFixed(date)) {
    return true;
  }
  if (d.getDay() === MONDAY && isFixed(addDays(date, -1))) {
    return true;
  }
  const nth = Math.ceil(d.getDate() / 7);
  const isLast = parseDate(addDays(date, 7)).getMonth() !== d.getMonth();
  return FLOATING_HOLIDAYS.some(
    ([month, weekday, which]) =>
      month === d.getMonth() + 1 && weekday === d.getDay() && (which === -1 ? isLast : which === nth),
  );
}

/** Direct deposit due on a closed day comes on the business day before. */
export function businessDayOnOrBefore(date: IsoDate): IsoDate {
  while (isBankClosed(date)) {
    date = addDays(date, -1);
  }
  return date;
}
/** When the money really arrives for a scheduled date. */
export const paydayFor = (rule: Repeating, scheduled: IsoDate) =>
  rule.kind === 'pay' && rule.adj ? businessDayOnOrBefore(scheduled) : scheduled;
