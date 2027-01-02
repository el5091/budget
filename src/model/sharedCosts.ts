/* Expenses shared with others. The expense keeps the full amount, as the card or bank shows it; each person's part is
   an IOU that points at it. Only your own share counts as spent. */
import { money } from '../lib/format.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import type { Expense, Iou, IsoDate, Person, RepeatingExpense } from './types.ts';

export const partsOf = (expenseId: string) => records.owed.filter((o) => o.exp === expenseId);
export const othersShare = (expense: Expense) => roundCents(sumBy(partsOf(expense.id), (o) => o.amt));
/** What an expense cost you: all of it, less what others owe or paid back. */
export const ownShare = (expense: Expense) =>
  expense.amt > 0 ? Math.max(0, roundCents(expense.amt - othersShare(expense))) : expense.amt;

export const canShare = ({ cat, amt }: Pick<Expense, 'cat' | 'amt'>) =>
  (cat === 'needs' || cat === 'wants') && amt > 0;

/** Everyone's part. Those without an amount share the rest equally with you; an odd cent is yours. */
export function shareOut(total: number, people: Person[]) {
  const fixed = sumBy(people, (p) => p.amount);
  const equal = people.filter((p) => !p.amount).length;
  const rest = Math.max(0, total - fixed);
  const part = Math.floor(Math.round((rest / (equal + 1)) * 1e4) / 100) / 100;
  const parts = people.map((p) => p.amount || part);
  return { part, parts, own: roundCents(total - sumBy(parts, (x) => x)) };
}
/** A total of zero is one that is not known yet. */
export function shareProblem(total: number, people: Person[]) {
  if (!people.length || people.some((p) => !p.who)) {
    return 'Say who you split it with.';
  }
  if (!total) {
    return '';
  }
  const { parts, own } = shareOut(total, people);
  if (own < 0) {
    return `Their parts add up to more than ${money(total)}.`;
  }
  return parts.some((part) => !(part > 0)) ? 'Nothing is left for everyone to pay.' : '';
}
export const iousFor = (
  expense: { id: string; desc: string; date: IsoDate; amt: number },
  people: Person[],
  idOf: (index: number) => string,
): Iou[] =>
  shareOut(expense.amt, people).parts.map((amt, i) => ({
    id: idOf(i),
    who: people[i]!.who,
    amt,
    date: expense.date,
    note: expense.desc,
    paid: false,
    exp: expense.id,
  }));

const sharersOf = ({ t, share = [] }: RepeatingExpense, amt: number) =>
  canShare({ cat: t.cat, amt }) && share.length && !shareProblem(amt, share) ? share : [];
/** What a repeating bill of some size costs you. */
export const ownPartOf = (rule: RepeatingExpense, amt: number) => shareOut(amt, sharersOf(rule, amt)).own;
/** The IOUs of a repeating bill. Their ids are the same on every device, like the bill's own. */
export const iousOfBill = (rule: RepeatingExpense, bill: Expense) =>
  iousFor(bill, sharersOf(rule, bill.amt), (i) => `${bill.id}_${i}`);

const listed = (parts: { who: string; amt: number }[]) =>
  parts.map(({ who, amt }) => `${who} ${money(amt)}`).join(', ');
/** "Split: Sam $20.00. Your share is $20.00." */
export const shareText = (expense: Expense) =>
  `Split: ${listed(partsOf(expense.id))}. Your share is ${money(ownShare(expense))}.`;
