/* The week that ended last Saturday, looked back at in the weekly check-in. */
import { addDays, parseDate } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { categoryInfo } from './buckets.ts';
import { subcategoryName } from './subcategories.ts';
import type { Expense, IsoDate } from './types.ts';
import { comingUp, lastLogged } from './upcoming.ts';

const DAYS = 7;
/** How many earlier weeks make the usual one, and how few are too few to say. */
const EARLIER_WEEKS = 4;
const FEWEST_WEEKS = 2;
const TOP = 3;
/** A bill is worth a mention from this much above its average. */
const HIGHER_SHARE = 0.2;
const HIGHER_AMOUNT = 10;

export interface Week {
  from: IsoDate;
  to: IsoDate;
}
/** The last full week, Sunday to Saturday. */
export function lastWeek(): Week {
  const to = addDays(clock.today, -(parseDate(clock.today).getDay() + 1));
  return { from: addDays(to, 1 - DAYS), to };
}

const isLiving = (e: Expense) => e.cat === 'needs' || e.cat === 'wants';
/** Everything but bills that repeat, so a week with the rent in it can be compared. */
const isEveryday = (e: Expense) => isLiving(e) && !e.rec;
const inWeek =
  ({ from, to }: Week) =>
  (e: Expense) =>
    e.date >= from && e.date <= to;
const total = (expenses: Expense[]) => roundCents(sumBy(expenses, (e) => e.amt));

function usualWeek({ from }: Week): number | null {
  const first = records.exp.reduce((least, e) => (e.date < least ? e.date : least), from);
  const weeks: number[] = [];
  for (let i = 1; i <= EARLIER_WEEKS; i++) {
    const start = addDays(from, -DAYS * i);
    if (start < first) {
      break;
    }
    weeks.push(
      total(records.exp.filter(isEveryday).filter(inWeek({ from: start, to: addDays(start, DAYS - 1) }))),
    );
  }
  return weeks.length < FEWEST_WEEKS ? null : roundCents(sumBy(weeks, (n) => n) / weeks.length);
}

export interface HigherBill {
  name: string;
  amount: number;
  usual: number;
}
/** Bills that repeat and came to clearly more than the few before. */
function higherBills(week: Expense[]): HigherBill[] {
  return week.flatMap((expense) => {
    const rule = records.rec.find((r) => r.id === expense.rec);
    const before = rule
      ? lastLogged(
          rule,
          records.exp.filter((e) => e.date < expense.date),
        )
      : [];
    const usual = before.length ? roundCents(sumBy(before, (e) => e.amt) / before.length) : Infinity;
    const isHigher = expense.amt >= usual * (1 + HIGHER_SHARE) && expense.amt - usual >= HIGHER_AMOUNT;
    return isHigher ? [{ name: expense.desc, amount: expense.amt, usual }] : [];
  });
}

export interface WeekReview {
  /** Needs and Wants without bills that repeat. */
  everyday: number;
  /** An average week of that; null while it is too early to say. */
  usual: number | null;
  bills: number;
  /** Put into Savings and Investments. */
  saved: number;
  top: { name: string; amount: number }[];
  higher: HigherBill[];
  /** Bills in the week from today. */
  next: { count: number; amount: number; isGuess: boolean };
}
export function reviewWeek(week: Week): WeekReview {
  const expenses = records.exp.filter(inWeek(week));
  const everyday = expenses.filter(isEveryday);
  const byCategory = groupBy(everyday, (e) => subcategoryName(e) || categoryInfo(e.cat).name);
  const bills = comingUp(records, clock.today, DAYS).filter((c) => c.kind === 'needs' || c.kind === 'wants');
  return {
    everyday: total(everyday),
    usual: usualWeek(week),
    bills: total(expenses.filter((e) => isLiving(e) && e.rec)),
    saved: total(expenses.filter((e) => e.cat === 'savings' || e.cat === 'invest')),
    top: byCategory
      .map(([name, list]) => ({ name, amount: total(list) }))
      .filter(({ amount }) => amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, TOP),
    higher: higherBills(expenses.filter(isLiving)),
    next: {
      count: bills.length,
      amount: roundCents(sumBy(bills, (b) => b.amount ?? 0)),
      isGuess: bills.some((b) => b.estimated),
    },
  };
}
