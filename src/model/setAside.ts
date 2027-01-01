/* Big bills in budgets that run by payday. Rent paid from one check would make that budget look terrible and the next
   one great. A bill that is set aside for counts in equal parts in each budget that starts in the time before it is due,
   so together they are exactly what it cost. Entries and balances stay as they are: only what a budget counts changes. */
import { addDays } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { currentPeriod, isByPay, periodBefore, periodOf, periodsPerMonth, viewedPeriod } from './period.ts';
import type { Period } from './period.ts';
import { FREQUENCIES, entryIdFor, nextDate, nextDateAfter, previousDate, scheduledFor } from './schedule.ts';
import { ownPartOf, ownShare } from './sharedCosts.ts';
import { breakdown } from './subcategories.ts';
import type { SplitBucket } from './subcategories.ts';
import type { Expense, IsoDate, Repeating, RepeatingExpense } from './types.ts';
import { alreadyLogged, expectedBill } from './upcoming.ts';

/** No bill repeats less often than this. */
const LONGEST_WAIT_DAYS = 31;
/** What is usual is told from about three months before. */
const USUAL_DAYS = 100;

const isSpread = (rule: Repeating): rule is RepeatingExpense =>
  rule.kind === 'exp' && !!rule.spread && (rule.t.cat === 'needs' || rule.t.cat === 'wants');
const spreadRules = () => (isByPay() ? records.rec.filter(isSpread) : []);
/** Whether a repeating entry is counted in parts, so that what is still to come of it must not be added. */
export const isSetAside = (ruleId: string) => spreadRules().some((r) => r.id === ruleId);

interface Occurrence {
  rule: RepeatingExpense;
  due: IsoDate;
  isPaid: boolean;
  parts: { from: IsoDate; amount: number }[];
}
function inParts(rule: RepeatingExpense, due: IsoDate, amount: number): Occurrence['parts'] {
  const previous = previousDate(rule, due);
  const starts: IsoDate[] = [];
  let period: Period = periodOf(due);
  for (; period.from > previous; period = periodBefore(period)) {
    starts.unshift(period.from);
  }
  if (!starts.length) {
    starts.push(period.from); // it comes more often than pay
  }
  const part = Math.floor((amount / starts.length) * 100 + 1e-6) / 100;
  const last = roundCents(amount - part * (starts.length - 1));
  return starts.map((from, i) => ({ from, amount: i === starts.length - 1 ? last : part }));
}
/** Each time a bill was or will be due in a range. */
function occurrences(rule: RepeatingExpense, from: IsoDate, to: IsoDate): Occurrence[] {
  const logged = records.exp.filter((e) => e.rec === rule.id);
  const paid = logged
    .map((entry) => ({ due: scheduledFor(entry), amount: ownShare(entry) }))
    .filter(({ due }) => due >= from && due <= to);
  const ids = new Set(logged.map((e) => e.id));
  const unpaid: IsoDate[] = [];
  for (let due = rule.active ? nextDate(rule) : null; due && due <= to; due = nextDateAfter(rule, due)) {
    const isLogged =
      ids.has(entryIdFor(rule, due)) || (due <= clock.today && !!alreadyLogged(rule, due, records.exp));
    if (!isLogged && due >= from) {
      unpaid.push(due);
    }
  }
  const expected = ownPartOf(rule, expectedBill(rule, records.exp).amount ?? 0);
  return [
    ...paid.map(({ due, amount }) => ({ rule, due, isPaid: true, parts: inParts(rule, due, amount) })),
    ...unpaid.map((due) => ({ rule, due, isPaid: false, parts: inParts(rule, due, expected) })),
  ];
}

/** What counts as spent in the budgets of a range: each expense, with bills that are set aside for in parts. */
export function budgetExpenses(from: IsoDate, to: IsoDate): Expense[] {
  const rules = spreadRules();
  if (!rules.length) {
    return records.exp;
  }
  const ids = new Set(rules.map((r) => r.id));
  const parts = rules.flatMap((rule) =>
    occurrences(rule, from, addDays(to, LONGEST_WAIT_DAYS)).flatMap(({ due, parts: list }) =>
      list.map((part, i): Expense => ({
        ...rule.t,
        desc: list.length > 1 ? `${rule.t.desc}, set aside` : rule.t.desc,
        id: `${entryIdFor(rule, due)}-${i}`,
        date: part.from,
        amt: part.amount,
        to: '',
      })),
    ),
  );
  return [...records.exp.filter((e) => !e.rec || !ids.has(e.rec)), ...parts.filter((e) => e.amt > 0)];
}
/** What a bucket went to in the budget on screen. */
export function viewedBreakdown(bucket: SplitBucket) {
  const period = viewedPeriod();
  return breakdown(budgetExpenses(addDays(period.from, -USUAL_DAYS), period.to), bucket, period);
}

/** How much of a bill still to come should be there by now. */
export function heldFor(ruleId: string, due: IsoDate) {
  const rule = spreadRules().find((r) => r.id === ruleId);
  const [bill] = rule ? occurrences(rule, due, due).filter((o) => !o.isPaid) : [];
  const { from } = currentPeriod();
  return roundCents(sumBy(bill?.parts ?? [], (part) => (part.from <= from ? part.amount : 0)));
}

export interface BigBill {
  rule: RepeatingExpense;
  isOn: boolean;
  due: IsoDate;
  /** Zero while it is not known. */
  amount: number;
  parts: number;
  held: number;
}
/** Bills that come less often than pay, which are the ones worth setting aside for. Largest first. */
export function bigBills(): BigBill[] {
  if (!isByPay()) {
    return [];
  }
  const perMonth = periodsPerMonth();
  const { from } = currentPeriod();
  const isBig = (rule: Repeating): rule is RepeatingExpense =>
    rule.kind === 'exp' &&
    rule.active &&
    (rule.t.cat === 'needs' || rule.t.cat === 'wants') &&
    FREQUENCIES[rule.freq].perMonth < perMonth - 0.1;
  return records.rec
    .filter(isBig)
    .flatMap((rule) => {
      const to = addDays(clock.today, 2 * LONGEST_WAIT_DAYS);
      const [next] = occurrences(rule, addDays(clock.today, -LONGEST_WAIT_DAYS), to).filter((o) => !o.isPaid);
      if (!next) {
        return [];
      }
      const held = sumBy(next.parts, (part) => (part.from <= from ? part.amount : 0));
      const amount = roundCents(sumBy(next.parts, (part) => part.amount));
      const parts = next.parts.length;
      return [{ rule, isOn: !!rule.spread, due: next.due, amount, parts, held: roundCents(held) }];
    })
    .sort((a, b) => b.amount - a.amount || a.rule.id.localeCompare(b.rule.id));
}
