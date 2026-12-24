/* Savings goals. A goal is not a pot of its own: it counts the real money in one account. Goals in the same
   account fill in order, so no dollar counts twice. */
import { DAY_MS, addDays, parseDate } from '../lib/dates.ts';
import { clamp, roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { accountFlow, balanceToday, findAccount } from './balances.ts';
import type { Account, Goal, IsoDate } from './types.ts';

const DAYS_A_MONTH = 30.4375;
/** Growth is averaged over this many days, or since the account was first used. */
const PACE_DAYS = 90;
const FEWEST_DAYS = 14;
/** Later than this is not worth calling a date. */
const FARTHEST_DAYS = 50 * 365;

const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS);

/** An account's goals, first in line first. */
export const goalsOf = (accountId: string) =>
  records.goal
    .filter((g) => g.acct === accountId)
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));

/** The money in an account that is meant for goals: all but what each goal said to leave out. */
function setAside(account: Account, goals: Goal[]) {
  const balance = balanceToday(account);
  return Math.min(balance, balance - sumBy(goals, (g) => g.out ?? 0));
}
const amountsBefore = (goal: Goal, goals: Goal[]) =>
  sumBy(
    goals.slice(
      0,
      goals.findIndex((g) => g.id === goal.id),
    ),
    (g) => g.amt,
  );

/** What a month adds to an account, on average; null while it is too early to tell. Balance corrections and
    market moves are not counted. */
export function monthlyPace(account: Account): number | null {
  const windowStart = addDays(clock.today, -PACE_DAYS);
  const dates = [
    ...records.pay.filter((p) => p.to === account.id || p.split?.some((s) => s.to === account.id)),
    ...records.exp.filter((e) => e.from === account.id || e.to === account.id),
  ].map((entry) => entry.date);
  const first = dates.reduce((least, date) => (date < least ? date : least), clock.today);
  const start = first > windowStart ? first : windowStart;
  const days = daysBetween(start, clock.today);
  if (days < FEWEST_DAYS) {
    return null;
  }
  const flow = accountFlow(account.id, (date) => !!date && date >= start && date <= clock.today);
  return ((flow.in - flow.out) / Math.max(days, DAYS_A_MONTH)) * DAYS_A_MONTH;
}

export interface GoalProgress {
  saved: number;
  isReached: boolean;
  /** What the account grows by in a month; null when unknown. */
  monthly: number | null;
  /** When it is reached at that pace. */
  reachedOn: IsoDate | null;
  /** A month's saving needed to make the goal's own date. */
  needed: number | null;
}
export function goalProgress(goal: Goal): GoalProgress {
  const account = findAccount(goal.acct);
  if (!account) {
    return { saved: 0, isReached: false, monthly: null, reachedOn: null, needed: null };
  }
  const goals = goalsOf(goal.acct);
  const money = setAside(account, goals) - amountsBefore(goal, goals);
  const saved = roundCents(clamp(money, 0, goal.amt));
  const isReached = saved >= goal.amt;
  const monthly = monthlyPace(account);
  // those in front of it have to fill up first
  const missing = goal.amt - money;
  const days = monthly && monthly > 0 ? Math.ceil((missing / monthly) * DAYS_A_MONTH) : Infinity;
  const daysLeft = goal.by ? daysBetween(clock.today, goal.by) : 0;
  return {
    saved,
    isReached,
    monthly,
    reachedOn: !isReached && days <= FARTHEST_DAYS ? addDays(clock.today, days) : null,
    needed: !isReached && daysLeft > 0 ? (missing / daysLeft) * DAYS_A_MONTH : null,
  };
}

/**
 * What a goal must leave out of its account so that exactly `counted` is saved toward it now. When the account
 * does not have that much for it, returns the most it can be.
 */
export function countToward(goal: Goal, counted: number): { out: number } | { most: number } {
  const account = findAccount(goal.acct);
  if (!account) {
    return { out: 0 };
  }
  const others = goalsOf(goal.acct).filter((g) => g.id !== goal.id);
  const before = sumBy(
    others.filter((g) => g.rank < goal.rank),
    (g) => g.amt,
  );
  const free = setAside(account, others) - before;
  const most = Math.max(0, roundCents(balanceToday(account) - before));
  if (counted >= goal.amt && free >= goal.amt) {
    return { out: 0 };
  }
  if (counted > most) {
    return { most };
  }
  return { out: free <= 0 && !counted ? 0 : roundCents(free - counted) };
}

/** Every goal of the account with its new place, this one first. */
export const moveFirst = (goal: Goal): Goal[] =>
  [goal, ...goalsOf(goal.acct).filter((g) => g.id !== goal.id)].map((g, i) => ({ ...g, rank: i + 1 }));
export const lastRank = (accountId: string) => Math.max(0, ...goalsOf(accountId).map((g) => g.rank));
