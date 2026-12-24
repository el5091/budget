/* What is on the way: repeating entries that have not come yet, and entries dated ahead. Used to tell whether
   each account can cover its bills. */
import { addDays } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { amountPaidTo, paidAccountIds, splitAmounts } from './paychecks.ts';
import { nextDate, nextDateAfter, paydayFor } from './schedule.ts';
import type {
  Category,
  ExpenseTemplate,
  IsoDate,
  Paycheck,
  PaycheckTemplate,
  Records,
  Repeating,
  RepeatingPaycheck,
} from './types.ts';

/** How many earlier paychecks to look at when the amount varies. */
const PAST_CHECKS = 3;

export interface Coming {
  date: IsoDate;
  name: string;
  kind: Category | 'pay';
  /** Null when a paycheck varies and nothing is known about it. */
  amount: number | null;
  /** A guess at a paycheck that varies. */
  estimated: boolean;
  /** What it adds to each account; negative when money leaves. */
  moves: Record<string, number>;
  /** What to open when it is tapped. */
  ref: { collection: 'rec' | 'pay' | 'exp'; id: string };
}

function comingExpense(
  date: IsoDate,
  { desc, amt, cat, from, to }: ExpenseTemplate,
  ref: Coming['ref'],
): Coming {
  const moves: Coming['moves'] = {};
  if (from !== to) {
    if (from) {
      moves[from] = -amt;
    }
    if (to) {
      moves[to] = amt;
    }
  }
  return { date, name: desc, kind: cat, amount: amt, estimated: false, moves, ref };
}

function comingPaycheck(
  date: IsoDate,
  template: PaycheckTemplate,
  ref: Coming['ref'],
  { net, estimated }: { net: number | null; estimated: boolean },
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
  return { date, name: template.src || 'Paycheck', kind: 'pay', amount: net, estimated, moves, ref };
}

/** For a paycheck that varies: the lowest of the last few, so the guess is on the careful side. */
function expectedPay(rule: RepeatingPaycheck, paychecks: Paycheck[]) {
  if (!rule.vary) {
    return { net: rule.t.net, estimated: false };
  }
  const recent = paychecks
    .filter((p) => p.rec === rule.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, PAST_CHECKS)
    .map((p) => p.net);
  return { net: recent.length ? Math.min(...recent) : rule.t.net || null, estimated: true };
}

/** The dates a rule brings after today, up to and including `until`. */
function* datesAhead(rule: Repeating, today: IsoDate, until: IsoDate) {
  for (let scheduled = nextDate(rule); scheduled; scheduled = nextDateAfter(rule, scheduled)) {
    const date = paydayFor(rule, scheduled);
    if (date > until) {
      return;
    }
    if (date > today) {
      yield date;
    }
  }
}

/** Everything due after today and within `days`, soonest first; on the same day, money in comes first. */
export function comingUp(
  { rec, pay, exp }: Pick<Records, 'rec' | 'pay' | 'exp'>,
  today: IsoDate,
  days: number,
): Coming[] {
  const until = addDays(today, days);
  const isAhead = ({ date }: { date: IsoDate }) => date > today && date <= until;
  const repeating = rec
    .filter((rule) => rule.active)
    .flatMap((rule) => {
      const ref = { collection: 'rec', id: rule.id } as const;
      return [...datesAhead(rule, today, until)].map((date) =>
        rule.kind === 'pay'
          ? comingPaycheck(date, rule.t, ref, expectedPay(rule, pay))
          : comingExpense(date, rule.t, ref),
      );
    });
  const datedAhead = [
    ...pay
      .filter(isAhead)
      .map((p) =>
        comingPaycheck(p.date, p, { collection: 'pay', id: p.id }, { net: p.net, estimated: false }),
      ),
    ...exp.filter(isAhead).map((e) => comingExpense(e.date, e, { collection: 'exp', id: e.id })),
  ];
  const isOut = (item: Coming) => Number(item.kind !== 'pay');
  return [...repeating, ...datedAhead].sort((a, b) => a.date.localeCompare(b.date) || isOut(a) - isOut(b));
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
      leftWithoutGuesses + sumBy(items, (item) => (item.estimated ? 0 : moveOf(item))),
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
