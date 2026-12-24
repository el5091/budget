/* Savings goals. A goal is not a pot of its own: it counts the real money in one account. Goals in the same
   account fill in order, so no dollar counts twice. Money there for other things is a number on the account
   (`keep`), not on a goal, so changing one goal never moves another. */
import { DAY_MS, addDays, parseDate } from '../lib/dates.ts';
import { clamp, roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { isLiability } from './accountTypes.ts';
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

const byPlace = (a: Goal, b: Goal) => a.rank - b.rank || a.id.localeCompare(b.id);
/** An account's goals, first in line first. */
export const goalsOf = (accountId: string) => records.goal.filter((g) => g.acct === accountId).sort(byPlace);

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
  /** False when its account was deleted or became a debt. */
  hasAccount: boolean;
  saved: number;
  /** Whole percent, and 100 only once it is all there. */
  percent: number;
  isReached: boolean;
  /** What the account grows by in a month; null when unknown. */
  monthly: number | null;
  /** When it is reached at that pace. */
  reachedOn: IsoDate | null;
  /** A month's saving needed to make the goal's own date. */
  needed: number | null;
}
/** `keep` is what stays out of the goals; pass another amount to see what it would do. */
export function goalProgress(goal: Goal, keep?: number): GoalProgress {
  const account = findAccount(goal.acct);
  if (!account || isLiability(account)) {
    const unknown = { monthly: null, reachedOn: null, needed: null };
    return { hasAccount: false, saved: 0, percent: 0, isReached: false, ...unknown };
  }
  const inFront = goalsOf(goal.acct).filter((g) => g.id !== goal.id && byPlace(g, goal) < 0);
  const money = balanceToday(account) - (keep ?? account.keep ?? 0) - sumBy(inFront, (g) => g.amt);
  const saved = roundCents(clamp(money, 0, goal.amt));
  const isReached = saved >= goal.amt;
  const monthly = monthlyPace(account);
  // those in front of it have to fill up first
  const missing = goal.amt - money;
  const days = monthly && monthly > 0 ? Math.ceil((missing / monthly) * DAYS_A_MONTH) : Infinity;
  const daysLeft = goal.by ? daysBetween(clock.today, goal.by) : 0;
  return {
    hasAccount: true,
    saved,
    percent: goal.amt > 0 ? Math.floor((Math.round(saved * 100) * 100) / Math.round(goal.amt * 100)) : 0,
    isReached,
    monthly,
    reachedOn: !isReached && days <= FARTHEST_DAYS ? addDays(clock.today, days) : null,
    needed: !isReached && daysLeft > 0 ? (missing / daysLeft) * DAYS_A_MONTH : null,
  };
}

/** Every goal of the account with its new place, this one first. */
export const moveFirst = (goal: Goal): Goal[] =>
  [goal, ...goalsOf(goal.acct).filter((g) => g.id !== goal.id)].map((g, i) => ({ ...g, rank: i + 1 }));
export const lastRank = (accountId: string) => Math.max(0, ...goalsOf(accountId).map((g) => g.rank));
