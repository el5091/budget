import { addMonths, monthEnd, monthOf } from '../lib/dates.ts';
import { sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { isLiability } from './accountTypes.ts';
import { isBucket, perBucket } from './buckets.ts';
import { marketChange } from './holdings.ts';
import { isExtra, isPlanned } from './moneyIn.ts';
import { newestFirst } from './order.ts';
import { amountPaidTo, paidAccountIds } from './paychecks.ts';
import { monthPeriod, periodOf, viewedPeriod, within } from './period.ts';
import type { Period } from './period.ts';
import { budgetExpenses } from './setAside.ts';
import { ownShare } from './sharedCosts.ts';
import type { Account, Bucket, IsoDate, IsoMonth, Paycheck, PaycheckTemplate } from './types.ts';

export const findAccount = (id: string | undefined) => records.acct.find((a) => a.id === id);
export const accountName = (id: string | undefined) => findAccount(id)?.name ?? '';
export const assetAccounts = () => records.acct.filter((a) => !isLiability(a));
export const liabilityAccounts = () => records.acct.filter(isLiability);
export const paycheckAccountNames = (paycheck: PaycheckTemplate) =>
  paidAccountIds(paycheck).map(accountName).filter(Boolean).join(' + ');

export const isRefund = (expense: { amt: number }) => expense.amt < 0;

/** Money that went in and out of an account on the days `counts` picks. `back` is the part of `in` from refunds. */
export function accountFlow(accountId: string, counts: (date: IsoDate | undefined) => boolean) {
  const paid = sumBy(records.pay, (p) => (counts(p.date) ? amountPaidTo(p, accountId) : 0));
  const movedIn = sumBy(records.exp, (e) => (e.to === accountId && counts(e.date) ? e.amt : 0));
  const repaid = sumBy(records.owed, (o) => (o.paid && o.to === accountId && counts(o.paidDate) ? o.amt : 0));
  const spent = records.exp.filter((e) => e.from === accountId && counts(e.date));
  const out = sumBy(spent, (e) => Math.max(0, e.amt));
  const back = sumBy(spent, (e) => Math.max(0, -e.amt));
  return { in: paid + movedIn + repaid + back, out, back };
}

/** What is in an account, or for cards and loans what is owed, now or at the end of an earlier day. */
export function balanceOf(account: Account, upTo?: IsoDate) {
  const flow = accountFlow(account.id, (date) => !upTo || (!!date && date <= upTo));
  const net = flow.in - flow.out;
  return isLiability(account) ? account.open - net : account.open + net + marketChange(account.id, upTo);
}

/** The balance without entries dated ahead. */
export function balanceToday(account: Account) {
  const ahead = accountFlow(account.id, (date) => !!date && date > clock.today);
  const net = ahead.in - ahead.out;
  return balanceOf(account) + (isLiability(account) ? net : -net);
}

export const netWorth = (upTo?: IsoDate) =>
  sumBy(records.acct, (a) => (isLiability(a) ? -1 : 1) * balanceOf(a, upTo));

export interface MonthStats {
  /** Pay, and other money in that is planned with. */
  paychecks: Paycheck[];
  /** All other money in, planned with or not. */
  extras: Paycheck[];
  gross: number;
  tax: number;
  ded: number;
  net: number;
  byBucket: Record<Bucket, number>;
  spent: number;
}
/** What came in and went out in one budget. */
export function periodStats(period: Period, expenses = budgetExpenses(period.from, period.to)): MonthStats {
  const isInside = within(period);
  const all = records.pay.filter((p) => isInside(p.date));
  const paychecks = all.filter(isPlanned);
  const byBucket = perBucket(() => 0);
  let spent = 0;
  for (const expense of expenses) {
    if (isInside(expense.date) && isBucket(expense.cat)) {
      const own = ownShare(expense);
      byBucket[expense.cat] += own;
      spent += own;
    }
  }
  return {
    paychecks,
    extras: all.filter(isExtra),
    gross: sumBy(paychecks, (p) => p.gross),
    tax: sumBy(paychecks, (p) => p.tax),
    ded: sumBy(paychecks, (p) => p.ded ?? 0),
    net: sumBy(paychecks, (p) => p.net),
    byBucket,
    spent,
  };
}
/** A calendar month as it was, with every bill where it was paid. */
export const monthStats = (month: IsoMonth) => periodStats(monthPeriod(month), records.exp);
export const viewedStats = () => periodStats(viewedPeriod());
export function viewedExpenses() {
  const isInside = within(viewedPeriod());
  return newestFirst(records.exp.filter((e) => isInside(e.date)));
}
export const allExpenses = () => newestFirst(records.exp);

/** Take-home to plan with: this budget's, or the last one that had a paycheck. */
export function planningIncome() {
  const viewed = viewedStats();
  const pay = records.pay.filter((p) => !isExtra(p));
  const latest = pay.reduce((last, p) => (p.date > last ? p.date : last), '');
  // a gift before the first paycheck says nothing about the income
  const hasPay = viewed.paychecks.some((p) => !isExtra(p));
  return hasPay || !latest ? viewed.net : periodStats(periodOf(latest)).net;
}

export interface TrendPoint extends MonthStats {
  month: IsoMonth;
  netWorth: number;
}
/** Month by month up to the viewed one, starting no earlier than the first entry. */
export function trend(months: number): TrendPoint[] {
  const dates = [...records.pay, ...records.exp].map((r) => r.date).sort();
  if (!dates.length && !records.acct.length) {
    return [];
  }
  const lastMonth = monthOf(clock.viewed);
  const firstEntry = dates[0] ? monthOf(dates[0]) : lastMonth;
  let month = addMonths(lastMonth, 1 - months);
  month = firstEntry > month ? firstEntry : month;
  month = month > lastMonth ? lastMonth : month;
  const points: TrendPoint[] = [];
  for (; month <= lastMonth; month = addMonths(month, 1)) {
    const end = monthEnd(month);
    points.push({ month, netWorth: netWorth(end > clock.today ? clock.today : end), ...monthStats(month) });
  }
  return points;
}

/** The account to offer first: the one most expenses came from, else a checking account. */
export function defaultAccountId() {
  const uses = new Map<string, number>();
  for (const { from } of records.exp) {
    const account = findAccount(from);
    if (account && !isLiability(account)) {
      uses.set(from, (uses.get(from) ?? 0) + 1);
    }
  }
  const [mostUsed] = [...uses].sort((a, b) => b[1] - a[1]);
  if (mostUsed) {
    return mostUsed[0];
  }
  const checking = records.acct
    .filter((a) => a.type === 'checking')
    .sort((a, b) => a.name.localeCompare(b.name));
  return (checking[0] ?? assetAccounts()[0])?.id ?? '';
}
