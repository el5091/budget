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
export function monthStats(month: IsoMonth): MonthStats {
  const all = records.pay.filter((p) => monthOf(p.date) === month);
  const paychecks = all.filter(isPlanned);
  const byBucket = perBucket(() => 0);
  let spent = 0;
  for (const expense of records.exp) {
    if (monthOf(expense.date) === month && isBucket(expense.cat)) {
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
export const viewedMonthStats = () => monthStats(clock.month);
export const viewedMonthExpenses = () =>
  newestFirst(records.exp.filter((e) => monthOf(e.date) === clock.month));
export const allExpenses = () => newestFirst(records.exp);

/** Take-home to plan with: this month's, or the last month that had a paycheck. */
export function planningIncome() {
  const month = viewedMonthStats();
  const pay = records.pay.filter((p) => !isExtra(p));
  const latest = pay.reduce((last, p) => (p.date > last ? p.date : last), '');
  // a gift before the first paycheck says nothing about the month's income
  const hasPay = month.paychecks.some((p) => !isExtra(p));
  return hasPay || !latest ? month.net : monthStats(monthOf(latest)).net;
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
  const firstEntry = dates[0] ? monthOf(dates[0]) : clock.month;
  let month = addMonths(clock.month, 1 - months);
  month = firstEntry > month ? firstEntry : month;
  month = month > clock.month ? clock.month : month;
  const points: TrendPoint[] = [];
  for (; month <= clock.month; month = addMonths(month, 1)) {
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
