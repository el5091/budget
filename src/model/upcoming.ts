/* What is on the way: repeating entries that have not come yet, and entries dated ahead. Used to tell whether
   each account can cover its bills. */
import { DAY_MS, addDays, parseDate } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { isSameShop, shopKey } from './bankMatch.ts';
import { nameOfPay } from './moneyIn.ts';
import { amountPaidTo, paidAccountIds, splitAmounts } from './paychecks.ts';
import { ownPartOf } from './sharedCosts.ts';
import { entryIdFor, nextDate, nextDateAfter, paydayFor } from './schedule.ts';
import type {
  Category,
  Expense,
  ExpenseTemplate,
  IsoDate,
  Paycheck,
  PaycheckTemplate,
  Records,
  Repeating,
  RepeatingExpense,
  RepeatingPaycheck,
} from './types.ts';

/** How many earlier ones to look at when the amount varies. */
const PAST_ENTRIES = 3;

export interface Coming {
  date: IsoDate;
  name: string;
  kind: Category | 'pay';
  /** Null when it varies and nothing is known about it. */
  amount: number | null;
  /** Your share, when others pay part of it. */
  own?: number;
  /** A guess at an amount that varies. */
  estimated: boolean;
  /** The day it was due, for what still waits for its amount. It counts as coming today. */
  due?: IsoDate;
  /** Money in that is not pay. */
  extra?: Paycheck['extra'];
  /** What it adds to each account; negative when money leaves. */
  moves: Record<string, number>;
  /** What to open when it is tapped. */
  ref: { collection: 'rec' | 'pay' | 'exp'; id: string };
}

interface Expected {
  amount: number | null;
  estimated: boolean;
}

function comingExpense(
  date: IsoDate,
  { desc, amt: fixed, cat, from, to }: ExpenseTemplate,
  ref: Coming['ref'],
  { amount, estimated }: Expected = { amount: fixed, estimated: false },
): Coming {
  const amt = amount ?? 0;
  const moves: Coming['moves'] = {};
  if (from !== to) {
    if (from) {
      moves[from] = -amt;
    }
    if (to) {
      moves[to] = amt;
    }
  }
  return { date, name: desc, kind: cat, amount, estimated, moves, ref };
}

function comingPaycheck(
  date: IsoDate,
  template: PaycheckTemplate,
  ref: Coming['ref'],
  { amount: net, estimated }: Expected,
): Coming {
  const known = net ?? 0;
  const paycheck: Paycheck = {
    ...template,
    id: ref.id,
    date,
    net: known,
    split: splitAmounts(template.split, known),
  };
  const accounts = paidAccountIds(paycheck).filter(Boolean);
  const moves = Object.fromEntries(accounts.map((id) => [id, amountPaidTo(paycheck, id)]));
  const extra = template.extra ? { extra: template.extra } : {};
  return { date, name: nameOfPay(template), kind: 'pay', amount: net, estimated, moves, ref, ...extra };
}

/** The last few entries a rule logged, newest first. */
export const lastLogged = <T extends { date: IsoDate; rec?: string }>(rule: Repeating, entries: T[]) =>
  entries
    .filter((entry) => entry.rec === rule.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, PAST_ENTRIES);

/** For a paycheck that varies: the lowest of the last few, so the guess is on the careful side. */
function expectedPay(rule: RepeatingPaycheck, paychecks: Paycheck[]) {
  if (!rule.vary) {
    return { amount: rule.t.net, estimated: false };
  }
  const recent = lastLogged(rule, paychecks).map((p) => p.net);
  return { amount: recent.length ? Math.min(...recent) : rule.t.net || null, estimated: true };
}

/** For a bill that varies: the highest of the last few, for the same reason. */
export function expectedBill(rule: RepeatingExpense, expenses: Expense[]) {
  if (!rule.vary) {
    return { amount: rule.t.amt, estimated: false };
  }
  const highest = Math.max(0, ...lastLogged(rule, expenses).map((e) => e.amt));
  return { amount: highest || rule.t.amt || null, estimated: true };
}

/** How far from its date a bill may have been logged by hand or from a bank file. */
const NEARBY_DAYS = 10;
const daysApart = (a: IsoDate, b: IsoDate) =>
  Math.abs(parseDate(a).getTime() - parseDate(b).getTime()) / DAY_MS;
/** The expense a waiting bill was already logged as, if there is one: the nearest by date. */
export function alreadyLogged({ t }: RepeatingExpense, scheduled: IsoDate, expenses: Expense[]) {
  const key = shopKey(t.desc);
  return expenses
    .filter(
      (e) =>
        !e.rec &&
        e.amt > 0 &&
        daysApart(e.date, scheduled) < NEARBY_DAYS + 0.5 && // half a day for clock changes
        (e.desc.toLowerCase() === t.desc.toLowerCase() || isSameShop(key, shopKey(e.desc))),
    )
    .sort((a, b) => daysApart(a.date, scheduled) - daysApart(b.date, scheduled))[0];
}

/** The dates a rule brings up to and including `until`: those after today, and for what waits for its amount
    also the days it was due. */
function* datesAhead(rule: Repeating, today: IsoDate, until: IsoDate) {
  for (let scheduled = nextDate(rule); scheduled; scheduled = nextDateAfter(rule, scheduled)) {
    const date = paydayFor(rule, scheduled);
    if (date > until) {
      return;
    }
    if (date > today || rule.vary) {
      yield { scheduled, date };
    }
  }
}

/** Everything due after today and within `days`, after what waits for its amount, soonest first; on the same day, money in comes first. */
export function comingUp(
  { rec, pay, exp }: Pick<Records, 'rec' | 'pay' | 'exp'>,
  today: IsoDate,
  days: number,
): Coming[] {
  const until = addDays(today, days);
  const isAhead = ({ date }: { date: IsoDate }) => date > today && date <= until;
  const loggedIds = new Set([...pay, ...exp].map((entry) => entry.id));
  const matched = new Set<Expense>();
  /** Whether something due by today still waits, rather than being logged by hand or on another device. */
  function isWaiting(rule: Repeating, scheduled: IsoDate) {
    const match =
      rule.kind === 'exp' &&
      alreadyLogged(
        rule,
        scheduled,
        exp.filter((e) => !matched.has(e)),
      );
    if (match) {
      matched.add(match);
    }
    return !match && !loggedIds.has(entryIdFor(rule, scheduled));
  }
  const repeating = rec
    .filter((rule) => rule.active)
    .flatMap((rule) => {
      const ref = { collection: 'rec', id: rule.id } as const;
      const expected = rule.kind === 'pay' ? expectedPay(rule, pay) : expectedBill(rule, exp);
      const on = (date: IsoDate) =>
        rule.kind === 'pay'
          ? comingPaycheck(date, rule.t, ref, expected)
          : {
              ...comingExpense(date, rule.t, ref, expected),
              ...(rule.share && expected.amount ? { own: ownPartOf(rule, expected.amount) } : {}),
            };
      return [...datesAhead(rule, today, until)].flatMap(({ scheduled, date }) => {
        if (date > today) {
          return [on(date)];
        }
        return isWaiting(rule, scheduled) ? [{ ...on(today), due: date }] : [];
      });
    });
  const datedAhead = [
    ...pay
      .filter(isAhead)
      .map((p) =>
        comingPaycheck(p.date, p, { collection: 'pay', id: p.id }, { amount: p.net, estimated: false }),
      ),
    ...exp.filter(isAhead).map((e) => comingExpense(e.date, e, { collection: 'exp', id: e.id })),
  ];
  const isOut = (item: Coming) => Number(item.kind !== 'pay');
  return [...repeating, ...datedAhead].sort((a, b) => a.date.localeCompare(b.date) || isOut(a) - isOut(b));
}

/** What people call a bill: not a transfer, saving, or a refund on its way. */
export const isBill = ({ kind, amount }: Coming) =>
  (kind === 'needs' || kind === 'wants') && (amount === null || amount >= 0);
export interface BillTotal {
  count: number;
  amount: number;
  /** Whether part of the amount is a guess, and how many bills have no known amount at all. */
  isGuess: boolean;
  unknown: number;
}
export function totalBills(coming: Coming[]): BillTotal {
  const bills = coming.filter(isBill);
  return {
    count: bills.length,
    amount: roundCents(sumBy(bills, (b) => b.amount ?? 0)),
    isGuess: bills.some((b) => b.estimated && b.amount !== null),
    unknown: bills.filter((b) => b.amount === null).length,
  };
}

export interface Outlook {
  /** The least left at the end of a day that money leaves, and when. */
  lowest: number;
  lowestOn: IsoDate;
  /** The first day there is not enough. */
  shortOn: IsoDate | null;
  /** Enough only if a paycheck that varies brings about what is expected. */
  needsPay: boolean;
}

/** How an account with this balance gets through what is coming; null if nothing leaves it. */
export function outlookFor(coming: Coming[], accountId: string, balance: number): Outlook | null {
  const moveOf = (item: Coming) => item.moves[accountId] ?? 0;
  let outlook: Outlook | null = null;
  let left = balance;
  let leftWithoutGuesses = balance;
  for (const [date, items] of groupBy(coming, (item) => item.date)) {
    left = roundCents(left + sumBy(items, moveOf));
    leftWithoutGuesses = roundCents(
      leftWithoutGuesses + sumBy(items, (item) => (item.estimated && item.kind === 'pay' ? 0 : moveOf(item))),
    );
    if (!items.some((item) => moveOf(item) < 0)) {
      continue;
    }
    outlook ??= { lowest: left, lowestOn: date, shortOn: null, needsPay: false };
    if (left < outlook.lowest) {
      outlook.lowest = left;
      outlook.lowestOn = date;
    }
    if (left < 0) {
      outlook.shortOn ??= date;
    }
    outlook.needsPay ||= leftWithoutGuesses < 0;
  }
  return outlook && { ...outlook, needsPay: outlook.needsPay && !outlook.shortOn };
}
