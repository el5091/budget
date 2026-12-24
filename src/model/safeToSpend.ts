/* What can be spent until the next paycheck without missing a bill, leaving a card unpaid or breaking the plan. */
import { addDays, monthEnd, monthOf } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { balanceToday, findAccount, monthStats } from './balances.ts';
import { goalProgress } from './goals.ts';
import { monthPlan } from './plans.ts';
import { getTargets, isAmountTarget } from './targets.ts';
import type { Account, IsoDate } from './types.ts';
import { comingUp } from './upcoming.ts';
import type { Coming } from './upcoming.ts';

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
  /** The next payday, or null when none is known and the month's end is used. */
  payday: IsoDate | null;
  /** The last day it has to last. */
  until: IsoDate;
  days: number;
  /** In checking and cash. `left` can be below zero. */
  money: { have: number; bills: number; cards: number; goals: number; left: number };
  /** Needs and Wants together; null while the month has no plan to go by. */
  plan: { planned: number; spent: number; bills: number; left: number } | null;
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
/** What a card needs: all that is owed now, or a payment already planned if that is more. */
function cardNeeds(card: Account, coming: Coming[]) {
  const planned = sumBy(coming, (item) => {
    const from = fromOf(item);
    return toOf(item) === card.id && from && isSpendingId(from) ? (item.amount ?? 0) : 0;
  });
  return Math.max(0, balanceToday(card), planned);
}

/** A paycheck counts unless all of it goes somewhere it is not spent from, like savings. */
const isPayday = (item: Coming) => {
  const accounts = Object.keys(item.moves);
  return item.kind === 'pay' && (!accounts.length || accounts.some(isSpendingId));
};

function planLeft(untilPayday: Coming[], restOfMonth: Coming[]): SafeToSpend['plan'] {
  const targets = getTargets();
  const stats = monthStats(monthOf(clock.today));
  const isKnown = EVERYDAY.every((key) => isAmountTarget(targets, key)) || stats.net > 0;
  if (!isKnown) {
    return null;
  }
  const { total } = monthPlan(stats.paychecks, targets);
  const planned = sumBy(EVERYDAY, (key) => total[key]);
  const spent = sumBy(EVERYDAY, (key) => stats.byBucket[key]);
  // a dollar target is for the whole month; a share of the pay so far only has to last until the next one
  const bills = sumBy(EVERYDAY, (key) =>
    sumBy(isAmountTarget(targets, key) ? restOfMonth : untilPayday, (item) =>
      item.kind === key ? (item.amount ?? 0) : 0,
    ),
  );
  const [p, s, b] = [planned, spent, bills].map(roundCents) as [number, number, number];
  return { planned: p, spent: s, bills: b, left: roundCents(p - s - b) };
}

/** Null without an account to spend from. */
export function safeToSpend(): SafeToSpend | null {
  const accounts = records.acct.filter(isSpendingAccount);
  if (!accounts.length) {
    return null;
  }
  const { today } = clock;
  const endOfMonth = monthEnd(monthOf(today));
  const coming = comingUp(records, today, LOOK_AHEAD_DAYS);
  const payday = coming.find(isPayday)?.date ?? null;
  const until = payday ? addDays(payday, -1) : endOfMonth;
  const before = coming.filter((item) => item.date <= until);
  const restOfMonth = coming.filter((item) => item.date <= endOfMonth && !isSpentAlready(item));

  const have = roundCents(sumBy(accounts, balanceToday));
  const bills = roundCents(sumBy(before, takes));
  const cards = roundCents(sumBy(records.acct.filter(isCard), (card) => cardNeeds(card, before)));
  const goals = roundCents(
    sumBy(records.goal, (goal) => (isSpendingId(goal.acct) ? goalProgress(goal).saved : 0)),
  );
  const left = roundCents(have - bills - cards - goals);
  const plan = planLeft(
    restOfMonth.filter((item) => item.date <= until),
    restOfMonth,
  );
  let days = 1;
  while (addDays(today, days) <= until) {
    days++;
  }
  return {
    amount: Math.max(0, Math.min(left, plan?.left ?? left)),
    payday,
    until,
    days,
    money: { have, bills, cards, goals, left },
    plan,
  };
}
/** Entries logged with a date ahead are already in the month's spending. */
const isSpentAlready = (item: Coming) => item.ref.collection === 'exp';
