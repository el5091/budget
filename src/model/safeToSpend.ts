/* What can be spent until the next paycheck without missing a bill, leaving a card unpaid or breaking the plan. */
import { addDays, daysBetween } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { balanceToday, findAccount, periodStats } from './balances.ts';
import { goalProgress } from './goals.ts';
import { isExtra } from './moneyIn.ts';
import { currentPeriod } from './period.ts';
import type { Period } from './period.ts';
import { wholePlan } from './payAhead.ts';
import { monthPlan } from './plans.ts';
import { heldFor, isSetAside } from './setAside.ts';
import { isAmountTarget, periodTargets } from './targets.ts';
import type { Account, IsoDate, Plan } from './types.ts';
import { comingUp } from './upcoming.ts';
import type { Coming } from './upcoming.ts';

/** Smaller paychecks than this share of the biggest one on the way are extra money, not payday. */
const PAYDAY_SHARE = 0.5;
/** A monthly paycheck is always within this many days. */
const LOOK_AHEAD_DAYS = 40;
const EVERYDAY = ['needs', 'wants'] as const;

const isSpendingAccount = (account: Account | undefined) =>
  account?.type === 'checking' || account?.type === 'cash';
const isCard = (account: Account | undefined) => account?.type === 'credit';
const isSpendingId = (id: string) => isSpendingAccount(findAccount(id));

export interface SafeToSpend {
  /** Never below zero. */
  amount: number;
  /** The next payday, or null when none is known and the end of this budget is used. */
  payday: IsoDate | null;
  /** The last day it has to last. */
  until: IsoDate;
  days: number;
  /** In checking and cash. `left` can be below zero. */
  money: {
    have: number;
    bills: number;
    cards: number;
    goals: number;
    /** Set aside so far for bills after payday. */
    aside: number;
    /** What else has to stay for them. */
    later: number;
    left: number;
  };
  /** Needs and Wants together; null while this budget has no plan to go by. With `share`, pay still to come was
      counted: `rest` is what the whole budget has left, and `left` the part of it until payday. */
  plan: {
    planned: number;
    spent: number;
    bills: number;
    left: number;
    share?: { rest: number; days: number; ofDays: number };
  } | null;
}

const fromOf = (item: Coming) => Object.keys(item.moves).find((id) => item.moves[id]! < 0);
const toOf = (item: Coming) => Object.keys(item.moves).find((id) => item.moves[id]! > 0);
const isEveryday = (item: Coming) => EVERYDAY.some((key) => key === item.kind);

/** What a coming expense takes out of the money at hand. Card payments are counted with the card's balance. */
function takes(item: Coming) {
  const [from, to] = [fromOf(item), toOf(item)];
  if (item.kind === 'pay' || (to && (isCard(findAccount(to)) || isSpendingId(to)))) {
    return 0;
  }
  const isPaidHere = from ? isSpendingId(from) || isCard(findAccount(from)) : isEveryday(item);
  return isPaidHere ? (item.amount ?? 0) : 0;
}
/** What a card needs: all that is owed now, or a payment already planned if that is more. A guess at a payment
    says nothing the balance does not. */
function cardNeeds(card: Account, coming: Coming[]) {
  const planned = sumBy(coming, (item) => {
    const from = fromOf(item);
    return toOf(item) === card.id && from && isSpendingId(from) && !item.estimated ? (item.amount ?? 0) : 0;
  });
  return Math.max(0, balanceToday(card), planned);
}

/** What a paycheck brings to spend; null when its amount is not known. */
function brings(item: Coming) {
  if (item.kind !== 'pay') {
    return 0;
  }
  const accounts = Object.keys(item.moves);
  if (item.amount === null && item.extra) {
    return 0; // interest of an unknown size is not worth stopping for
  }
  if (item.amount === null) {
    return !accounts.length || accounts.some(isSpendingId) ? null : 0;
  }
  return accounts.length ? sumBy(accounts, (id) => (isSpendingId(id) ? item.moves[id]! : 0)) : item.amount;
}
function findPayday(all: Coming[]) {
  const coming = all.filter((item) => !item.extra);
  const biggest = Math.max(0, ...coming.map((item) => brings(item) ?? 0));
  const isPayday = (item: Coming) => {
    const amount = brings(item);
    return amount === null || (amount > 0 && amount >= biggest * PAYDAY_SHARE);
  };
  return coming.find(isPayday)?.date ?? null;
}
/** What has to stay from before payday because later paychecks do not cover the bills after them. */
function neededLater(left: number, before: Coming[], after: Coming[]) {
  let level = left + sumBy(before, (item) => brings(item) ?? 0);
  let lowest = Infinity;
  for (const item of after) {
    const amount = brings(item);
    if (amount === null) {
      break; // nothing can be said past pay of an unknown size
    }
    level += amount - takes(item);
    if (takes(item)) {
      lowest = Math.min(lowest, level);
    }
  }
  return Math.max(0, Math.min(left - lowest, left));
}

function planLeft(until: IsoDate, restOfPeriod: Coming[]): SafeToSpend['plan'] {
  const untilPayday = restOfPeriod.filter((item) => item.date <= until);
  const targets = periodTargets();
  const period = currentPeriod();
  const stats = periodStats(period);
  const arrived = stats.paychecks.filter((p) => p.date <= clock.today);
  const isKnown = EVERYDAY.every((key) => isAmountTarget(targets, key)) || arrived.some((p) => !isExtra(p));
  if (!isKnown) {
    return null;
  }
  const inAll = wholePlan(period, stats);
  const whole = monthPlan(stats.paychecks, targets).total;
  const soFar = monthPlan(arrived, targets).total;
  const planned = sumBy(EVERYDAY, (key) => (isAmountTarget(targets, key) ? whole : soFar)[key]);
  const spent = sumBy(EVERYDAY, (key) => stats.byBucket[key]);
  // a dollar target is for the whole budget; a share of the pay so far only has to last until the next one
  const bills = sumBy(EVERYDAY, (key) =>
    sumBy(isAmountTarget(targets, key) ? restOfPeriod : untilPayday, (item) =>
      item.kind === key ? (item.own ?? item.amount ?? 0) : 0,
    ),
  );
  const [p, s, b] = [planned, spent, bills].map(roundCents) as [number, number, number];
  const soFarLeft = { planned: p, spent: s, bills: b, left: roundCents(p - s - b) };
  return inAll.isKnown && inAll.ahead.length && until < period.to
    ? higher(soFarLeft, shareUntil(until, period, inAll.total, s, restOfPeriod))
    : soFarLeft;
}
type PlanLeft = NonNullable<SafeToSpend['plan']>;
const higher = (a: PlanLeft, b: PlanLeft) => (b.left > a.left ? b : a);
/** Rent can use up the pay so far while the rest is on its way. What the whole budget has left is then spread evenly
    over its days, and this is the part until payday. */
function shareUntil(until: IsoDate, period: Period, total: Plan, spent: number, toCome: Coming[]): PlanLeft {
  const planned = roundCents(sumBy(EVERYDAY, (key) => total[key]));
  const bills = roundCents(sumBy(toCome.filter(isEveryday), (item) => item.own ?? item.amount ?? 0));
  const rest = roundCents(planned - spent - bills);
  const days = daysBetween(clock.today, until) + 1;
  const ofDays = daysBetween(clock.today, period.to) + 1;
  const left = rest > 0 ? Math.floor(((rest * days) / ofDays) * 100 + 1e-6) / 100 : rest;
  return { planned, spent, bills, left, share: { rest, days, ofDays } };
}

/** Null without an account to spend from. */
export function safeToSpend(): SafeToSpend | null {
  const accounts = records.acct.filter(isSpendingAccount);
  if (!accounts.length) {
    return null;
  }
  const { today } = clock;
  const period = currentPeriod();
  // a paycheck waiting for its amount is neither at hand nor the next payday
  const coming = comingUp(records, today, LOOK_AHEAD_DAYS).filter((c) => !(c.kind === 'pay' && c.due));
  const payday = findPayday(coming);
  const until = payday ? addDays(payday, -1) : period.to;
  const before = coming.filter((item) => item.date <= until);
  const restOfPeriod = coming.filter(
    (item) => (item.due ?? item.date) >= period.from && item.date <= period.to && !isCounted(item),
  );

  const have = roundCents(sumBy(accounts, balanceToday));
  const bills = roundCents(sumBy(before, takes));
  const cards = roundCents(sumBy(records.acct.filter(isCard), (card) => cardNeeds(card, before)));
  const goals = roundCents(
    sumBy(records.goal, (goal) => (isSpendingId(goal.acct) ? goalProgress(goal).saved : 0)),
  );
  const untilThen = roundCents(have - bills - cards - goals);
  const after = coming.filter((item) => item.date > until);
  const aside = roundCents(sumBy(after, (item) => (takes(item) ? heldFor(item.ref.id, item.date) : 0)));
  const needed = payday ? neededLater(untilThen, before, after) : 0;
  const later = roundCents(Math.max(0, needed - aside));
  const left = roundCents(untilThen - aside - later);
  const plan = planLeft(until, restOfPeriod);
  return {
    amount: Math.max(0, Math.min(left, plan?.left ?? left)),
    payday,
    until,
    days: daysBetween(today, until) + 1,
    money: { have, bills, cards, goals, aside, later, left },
    plan,
  };
}
/** Entries logged with a date ahead are already counted as spent, and so are the parts of a bill set aside for. */
const isCounted = ({ ref }: Coming) => ref.collection === 'exp' || isSetAside(ref.id);
