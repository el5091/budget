/* What money coming in on a bank statement is: pay, interest, a move between your own accounts, or something else. */
import { isLiability } from './accountTypes.ts';
import type { BankRow } from './bankFile.ts';
import { isSameShop, shopKey } from './bankMatch.ts';
import type { Logged } from './bankMatch.ts';
import { moneyIn } from './moneyIn.ts';
import { planFor, sharesOf, withPlan } from './plans.ts';
import { savingBucket } from './transfers.ts';
import type { Account, Expense, Paycheck, RepeatingPaycheck } from './types.ts';

const INTEREST = /\b(interest|dividends?|int (paid|pymt|earned)|div)\b/i;
const TAX_REFUND = /\b(irs|treas|tax)\b/i;
const PAY = /payroll|salary|paycheck|\bdir(ect)? ?dep/i;
const FROM_PEOPLE = /\b(zelle|venmo|cash ?app|paypal|apple cash|quickpay)\b/i;
const MOVE = /transfer|xfer|\b(tfr|trnsfr|trsf)\b/i;

const textOf = ({ desc, kind, type }: BankRow) => `${desc} ${kind} ${type}`.replaceAll('_', ' ');
export type IncomeKind = 'interest' | 'pay' | 'move' | 'other';
/** Money into a card or loan is a payment from another account. */
export function incomeKind(row: BankRow, isOwed: boolean): IncomeKind {
  const text = textOf(row);
  if (isOwed) {
    return 'move';
  }
  if (INTEREST.test(text)) {
    return 'interest';
  }
  if (TAX_REFUND.test(text) || FROM_PEOPLE.test(row.desc)) {
    return 'other';
  }
  return PAY.test(text) ? 'pay' : MOVE.test(text) ? 'move' : 'other';
}

/** Whether this line and an entry by that name are the same thing, even if the amounts are not. */
export const isSameIncome = (row: BankRow, kind: IncomeKind, name: string, isPay: boolean) =>
  isSameShop(shopKey(row.desc), shopKey(name)) ||
  (kind === 'pay' && isPay) ||
  (kind === 'interest' && !isPay && INTEREST.test(name));

const SHORTEST_WORD = 4;
/** Your accounts whose name is in the text. */
export function namedAccounts(desc: string, accounts: Account[]) {
  const text = ` ${shopKey(desc)} `;
  return accounts.filter((a) =>
    shopKey(a.name)
      .split(' ')
      .some((word) => word.length >= SHORTEST_WORD && text.includes(` ${word} `)),
  );
}
/** The account money was moved from, if only one can be meant. */
export function guessSource(desc: string, into: Account | undefined, accounts: Account[]) {
  const others = accounts.filter((a) => a.id !== into?.id && !isLiability(a));
  const ofType = (type: string) => others.filter((a) => a.type === type);
  const named = namedAccounts(desc, others);
  const likely = named.length
    ? named
    : /\bsav(ings?)?\b/i.test(desc)
      ? ofType('savings')
      : /\b(chk|chkg|checking)\b/i.test(desc) || (into && isLiability(into))
        ? ofType('checking')
        : [];
  return likely.length === 1 ? likely[0]!.id : '';
}

/** What a line of money in is saved as. "plan" and "kept" are money in that is or is not planned with. */
export type SavedAs = 'plan' | 'kept' | 'pay' | 'move' | 'refund';
export interface Income {
  as: SavedAs;
  /** The account it was moved from. */
  source: string;
  /** The repeating entry that waits for this amount, and the id its answer has. */
  answers?: { rule: RepeatingPaycheck; id: string };
}

export type NewEntry = { collection: 'exp'; record: Expense } | { collection: 'pay'; record: Paycheck };
/** `line` is the row as a refund: an amount below zero, into the account it is `from`. */
export function entryFor(line: Expense, income: Income | null, accounts: Account[]): NewEntry {
  if (!income || income.as === 'refund') {
    return { collection: 'exp', record: line };
  }
  const { id, date, desc, from: into } = line;
  const amount = -line.amt;
  if (income.as === 'move') {
    const find = (key: string) => accounts.find((a) => a.id === key);
    const cat = savingBucket(find(income.source), find(into)) ?? 'xfer';
    return { collection: 'exp', record: { id, date, desc, amt: amount, cat, from: income.source, to: into } };
  }
  const { answers } = income;
  const base = { id: answers?.id ?? id, date, ...(answers ? { rec: answers.rule.id } : {}) };
  if (income.as !== 'pay') {
    return { collection: 'pay', record: { ...moneyIn(desc, amount, into, income.as === 'plan'), ...base } };
  }
  const { plan, net = 0 } = answers?.rule.t ?? {};
  const planned = plan && net > 0 ? planFor(sharesOf(plan, net), amount) : undefined;
  const paycheck: Paycheck = { ...base, src: desc, gross: amount, tax: 0, net: amount, to: into };
  return { collection: 'pay', record: withPlan(paycheck, planned) };
}

/** An entry for the same money whose amount is a little different, such as a dividend that repeats. */
export const isSameButAmount = (row: BankRow, kind: IncomeKind, { income, desc }: Logged) =>
  !!income && kind !== 'move' && kind !== 'other' && isSameIncome(row, kind, desc, income === 'pay');
