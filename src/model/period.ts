/* What one budget covers: a calendar month, or the days from one payday to the next. Only how entries are grouped
   depends on it, so switching changes nothing that is saved. */
import { addDays, daysBetween, dayOf, monthEnd, monthOf } from '../lib/dates.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { isExtra, nameOfPay } from './moneyIn.ts';
import { FREQUENCIES, entryIdFor, nextDateAfter, paydayFor, scheduledBetween } from './schedule.ts';
import type { Frequency, IsoDate, IsoMonth, Paycheck, PeriodSettings, RepeatingPaycheck } from './types.ts';

export interface Period {
  from: IsoDate;
  to: IsoDate;
  /** Nobody knows yet when the next paycheck comes, so `to` is a guess. */
  isOpen?: true;
}

export const PERIOD_ID = 'period';
/** Starts a budget with every paycheck logged, for pay without a schedule. */
export const ANY_PAYCHECK = 'any';
/** Longer than the longest time between two scheduled paydays. */
const AROUND_DAYS = 45;
/** A check logged by hand this close to a scheduled payday is that one. */
const NEAR_DAYS = 3;
/** Without a schedule: a check much smaller than usual is not payday, and two this close are one payday. */
const SMALL_SHARE = 0.5;
const SAME_PAYDAY_DAYS = 3;
const MONTH_DAYS = 365.25 / 12;
const [SHORTEST, LONGEST] = [7, 62];
const RECENT = 6;
const DAYS_BETWEEN: Record<Frequency, number> = { weekly: 7, biweekly: 14, semi: 15, monthly: 30 };

export const savedPeriod = () => records.cfg.find((c) => c.id === PERIOD_ID) as PeriodSettings | undefined;

const median = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const isPay = (p: Paycheck) => !isExtra(p);
const isPayRule = (rule: { kind: string }): rule is RepeatingPaycheck => rule.kind === 'pay';

/** Repeating paychecks a budget could follow, the one that brings in most first. */
export function payRules(): RepeatingPaycheck[] {
  const rules = records.rec.filter(isPayRule).filter((r) => r.active && !isExtra(r.t));
  const latest = (rule: RepeatingPaycheck) =>
    records.pay.reduce<Paycheck | null>(
      (last, p) => (p.rec === rule.id && (!last || p.date > last.date) ? p : last),
      null,
    );
  const monthly = new Map(
    rules.map((r) => [r.id, (r.t.net || latest(r)?.net || 0) * FREQUENCIES[r.freq].perMonth]),
  );
  return rules.sort((a, b) => monthly.get(b.id)! - monthly.get(a.id)! || a.id.localeCompare(b.id));
}
export function followedRule(): RepeatingPaycheck | null {
  const { rule: chosen } = savedPeriod() ?? {};
  const rules = payRules();
  return chosen === ANY_PAYCHECK ? null : (rules.find((r) => r.id === chosen) ?? rules[0] ?? null);
}
/** Whether budgets run from payday to payday. Without any sign of pay there is nothing to go by. */
export const isByPay = () =>
  savedPeriod()?.by === 'pay' && (followedRule() !== null || records.pay.some(isPay));

export const monthPeriod = (month: IsoMonth): Period => ({ from: `${month}-01`, to: monthEnd(month) });
export const within =
  ({ from, to }: Period) =>
  (date: IsoDate | undefined) =>
    !!date && date >= from && date <= to;

/** The day the money for a scheduled payday came, or should come. */
function startFor(rule: RepeatingPaycheck, scheduled: IsoDate) {
  const expected = paydayFor(rule, scheduled);
  const id = entryIdFor(rule, scheduled);
  const isNear = (p: Paycheck) => Math.abs(daysBetween(expected, p.date)) <= NEAR_DAYS;
  const logged = records.pay.find((p) => p.id === id);
  if (logged) {
    return isNear(logged) ? logged.date : expected;
  }
  // before the rule existed the name may have been another
  const isSame = (p: Paycheck) =>
    scheduled < rule.start || nameOfPay(p).toLowerCase() === nameOfPay(rule.t).toLowerCase();
  const byHand = records.pay
    .filter((p) => isPay(p) && !p.rec && isNear(p) && isSame(p))
    .sort(
      (a, b) =>
        Math.abs(daysBetween(expected, a.date)) - Math.abs(daysBetween(expected, b.date)) || b.net - a.net,
    );
  return byHand[0]?.date ?? expected;
}
/** The budget a day belongs to, when they follow a schedule. */
export function scheduledPeriod(rule: RepeatingPaycheck, date: IsoDate): Period {
  const starts = scheduledBetween(rule, addDays(date, -AROUND_DAYS), addDays(date, AROUND_DAYS))
    .map((scheduled) => startFor(rule, scheduled))
    .sort();
  const from = starts.findLast((s) => s <= date)!;
  return {
    from,
    to: addDays(
      starts.find((s) => s > date)!,
      -1,
    ),
  };
}

/** Days that start a budget when each paycheck does, and the usual time between them. */
function loggedPaydays() {
  const pay = records.pay.filter(isPay);
  const usual = median(pay.map((p) => p.net)) ?? 0;
  const days: IsoDate[] = [];
  const dates = pay.filter((p) => p.net >= usual * SMALL_SHARE).map((p) => p.date);
  for (const date of dates.sort()) {
    if (!days.length || daysBetween(days.at(-1)!, date) > SAME_PAYDAY_DAYS) {
      days.push(date);
    }
  }
  const gaps = days.slice(1).map((day, i) => daysBetween(days[i]!, day));
  const { every } = savedPeriod() ?? {};
  const length = every ? DAYS_BETWEEN[every] : Math.round(median(gaps.slice(-RECENT)) ?? MONTH_DAYS);
  return { days, length: Math.min(LONGEST, Math.max(SHORTEST, length)) };
}
function loggedPeriod(date: IsoDate): Period {
  const { days, length } = loggedPaydays();
  const [first, last] = [days[0]!, days.at(-1)!];
  if (date < first) {
    const from = addDays(first, -Math.ceil(daysBetween(date, first) / length) * length);
    return { from, to: addDays(from, length - 1) };
  }
  const next = days.find((day) => day > date);
  if (next) {
    return { from: days.findLast((day) => day <= date)!, to: addDays(next, -1) };
  }
  // it lasts until another paycheck is logged, so never ends before today
  const { every } = savedPeriod() ?? {};
  const expected =
    every === 'monthly'
      ? addDays(nextDateAfter({ freq: every, start: last, day: dayOf(last) }, last)!, -1)
      : addDays(last, length - 1);
  const end = [expected, clock.today].sort()[1]!;
  if (date <= end) {
    return { from: last, to: end, ...(every && end === expected ? {} : { isOpen: true }) };
  }
  const from = addDays(end, 1 + Math.floor((daysBetween(end, date) - 1) / length) * length);
  return { from, to: addDays(from, length - 1) };
}

/** Whether anything says when the next paycheck comes. One logged check alone does not. */
export const isNextKnown = () =>
  !isByPay() || !!followedRule() || !!savedPeriod()?.every || loggedPaydays().days.length > 1;

/** The budget a day belongs to. Every day is in exactly one. */
export function periodOf(date: IsoDate): Period {
  if (!isByPay()) {
    return monthPeriod(monthOf(date));
  }
  const rule = followedRule();
  return rule ? scheduledPeriod(rule, date) : loggedPeriod(date);
}
export const periodBefore = ({ from }: Period) => periodOf(addDays(from, -1));
export const periodAfter = ({ to }: Period) => periodOf(addDays(to, 1));
export const currentPeriod = () => periodOf(clock.today);
export const viewedPeriod = () => periodOf(clock.viewed);
export const isCurrentViewed = () => within(viewedPeriod())(clock.today);

/** Moves to the budget before or after the one on screen. */
export function viewNext(direction: 1 | -1) {
  const next = direction > 0 ? periodAfter(viewedPeriod()) : periodBefore(viewedPeriod());
  clock.viewed = within(next)(clock.today) ? clock.today : next.to;
}

/** How many budgets make a month: dollar targets are saved per month. */
export function periodsPerMonth() {
  if (!isByPay()) {
    return 1;
  }
  const rule = followedRule();
  return rule ? FREQUENCIES[rule.freq].perMonth : MONTH_DAYS / loggedPaydays().length;
}

/** "month" or "pay period", for a sentence. */
export const periodWord = () => (isByPay() ? 'pay period' : 'month');
