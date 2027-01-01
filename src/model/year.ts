/* The year in review: a year added up from what was logged. Only days up to today count, and the year starts at
   its first entry, so someone who began in October is not told about nine silent months. */
import { addDays, addMonths, DAY_MS, monthEnd, monthOf, parseDate, yearOf } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { ownShare } from './sharedCosts.ts';
import { netWorth } from './balances.ts';
import { isSameShop, shopKey } from './bankMatch.ts';
import { categoryInfo } from './buckets.ts';
import { gainSinceBought, isListed, ownedHoldings } from './holdings.ts';
import { isExtra } from './moneyIn.ts';
import { findSubcategory, subcategoryName } from './subcategories.ts';
import type { Category, Expense, IsoDate, IsoMonth } from './types.ts';

/** Fewer entries than this make no story worth offering. */
const FEWEST_ENTRIES = 10;
const OFFER_FROM = '12-26';
const OFFER_TO = '01-31';
const TOP_CATEGORIES = 5;
const FEWEST_VISITS = 3;
const LATEST_VISITS = 5;
/** Days without spending say nothing about someone who just started. */
const FEWEST_DAYS = 14;
/** What shares are worth is only known for now, so later it no longer belongs to that year. */
const STOCKS_FOR_DAYS = 31;

/** Categories that hold bills, whether or not they are set to repeat. */
const BILLS = ['housing', 'utilities', 'phone', 'insurance', 'loans'];

const inYear = (year: string) => (record: { date: IsoDate }) =>
  yearOf(record.date) === year && record.date <= clock.today;
const isLiving = (e: Expense) => e.cat === 'needs' || e.cat === 'wants';
const isBill = (e: Expense) => !!e.rec || BILLS.includes(findSubcategory(subcategoryName(e))?.key ?? '');
const total = (expenses: Expense[]) => roundCents(sumBy(expenses, ownShare));
const daysBetween = (from: IsoDate, to: IsoDate) =>
  Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS);

const entriesOf = (year: string) => [...records.exp, ...records.pay].filter(inYear(year));

/** Years with something in them, newest first. */
export const reviewableYears = () =>
  [
    ...new Set(
      [...records.exp, ...records.pay].filter((r) => r.date <= clock.today).map((r) => yearOf(r.date)),
    ),
  ]
    .sort()
    .reverse();

/** The year to look back at now: around New Year, and only with enough logged. */
export function yearToOffer(): string | null {
  const day = clock.today.slice(5);
  const thisYear = yearOf(clock.today);
  const year = day >= OFFER_FROM ? thisYear : day <= OFFER_TO ? String(Number(thisYear) - 1) : null;
  return year && entriesOf(year).length >= FEWEST_ENTRIES ? year : null;
}

export interface MonthTotal {
  month: IsoMonth;
  amount: number;
}
export interface YearReview {
  year: string;
  since: IsoDate;
  to: IsoDate;
  isOver: boolean;
  entries: number;
  /** Every entry, oldest first. */
  log: { kind: Category | 'income'; amount: number }[];
  /** Take-home and all other money in. `other` is the part that is not pay. */
  earned: { total: number; paychecks: number; other: number; tax: number; months: MonthTotal[] };
  /** Needs and Wants, bills too, with refunds taken off. */
  spent: { total: number; perDay: number; months: MonthTotal[]; top: MonthTotal | null };
  categories: { name: string; amount: number }[];
  /** Where most purchases were made, bills aside. */
  shop: { name: string; visits: number; amount: number; latest: { date: IsoDate; amount: number }[] } | null;
  /** The largest single purchase that is no bill, and its part of all purchases. */
  biggest: { name: string; amount: number; date: IsoDate; percent: number } | null;
  /** Days without a purchase out of all, the longest run of them, and the weekday with the most purchases (Sunday is 0). */
  quiet: {
    days: number;
    of: number;
    longest: number;
    run: { from: IsoDate; to: IsoDate };
    weekday: number | null;
    busy: IsoDate[];
  } | null;
  /** Put into Savings and Investments. */
  saved: number;
  /** Before the first entry, then at the end of each month. */
  netWorth: { start: number; end: number; points: number[] };
  /** What the shares gained since they were bought, as of today, best first. */
  stocks: { gain: number; paid: number; list: { symbol: string; gain: number; paid: number }[] } | null;
}

function monthsBetween(from: IsoDate, to: IsoDate) {
  const months: IsoMonth[] = [];
  for (let month = monthOf(from); month <= monthOf(to); month = addMonths(month, 1)) {
    months.push(month);
  }
  return months;
}
const largest = <T>(items: T[], size: (item: T) => number): T | null =>
  items.reduce<T | null>((best, item) => (best && size(best) >= size(item) ? best : item), null);

/** The shop with the most purchases; among equals the one that got more money. */
function favoriteShop(purchases: Expense[]): YearReview['shop'] {
  const shops: { key: string; list: Expense[] }[] = [];
  for (const purchase of purchases) {
    const key = shopKey(purchase.desc);
    const shop = shops.find((s) => isSameShop(key, s.key));
    if (shop) {
      shop.list.push(purchase);
    } else if (key) {
      shops.push({ key, list: [purchase] });
    }
  }
  const top = largest(shops, ({ list }) => list.length * 1e9 + total(list));
  if (!top || top.list.length < FEWEST_VISITS) {
    return null;
  }
  // the shortest spelling has no store number in it
  const [name = ''] = top.list.map((e) => e.desc.trim()).sort((a, b) => a.length - b.length);
  const latest = top.list
    .map((e) => ({ date: e.date, amount: ownShare(e) }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, LATEST_VISITS);
  return { name, visits: top.list.length, amount: total(top.list), latest };
}

function quietDays(purchases: Expense[], from: IsoDate, to: IsoDate): YearReview['quiet'] {
  const length = daysBetween(from, to) + 1;
  if (length < FEWEST_DAYS) {
    return null;
  }
  const busy = new Set(purchases.map((e) => e.date));
  let longest = 0;
  let last = from;
  let run = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    run = busy.has(day) ? 0 : run + 1;
    if (run > longest) {
      longest = run;
      last = day;
    }
  }
  const byWeekday = groupBy(purchases, (e) => String(parseDate(e.date).getDay()));
  const busiest = largest(byWeekday, ([, list]) => list.length);
  return {
    days: length - busy.size,
    of: length,
    longest,
    run: { from: addDays(last, 1 - longest), to: last },
    weekday: busiest ? Number(busiest[0]) : null,
    busy: [...busy].sort(),
  };
}

function stocksNow(to: IsoDate): YearReview['stocks'] {
  const known = ownedHoldings().filter((h) => isListed(h) && h.cost != null && h.cost > 0);
  if (!known.length || daysBetween(to, clock.today) > STOCKS_FOR_DAYS) {
    return null;
  }
  const bySymbol = groupBy(known, (h) => h.sym).map(([symbol, list]) => {
    const { gain, paid } = gainSinceBought(list);
    return { symbol, gain, paid };
  });
  const { gain, paid } = gainSinceBought(known);
  return { gain, paid, list: bySymbol.sort((a, b) => b.gain / b.paid - a.gain / a.paid) };
}

/** Null when nothing was logged that year. */
export function reviewYear(year: string): YearReview | null {
  const entries = entriesOf(year);
  const since = entries.reduce((least, r) => (r.date < least ? r.date : least), `${year}-12-31`);
  if (!entries.length) {
    return null;
  }
  const lastDay = `${year}-12-31`;
  const to = lastDay < clock.today ? lastDay : clock.today;
  const expenses = records.exp.filter(inYear(year));
  const income = records.pay.filter(inYear(year));
  const living = expenses.filter(isLiving);
  const purchases = living.filter((e) => !isBill(e) && e.amt > 0);
  const months = monthsBetween(since, to);

  const spent = total(living);
  const byMonth = months.map((month) => ({
    month,
    amount: total(living.filter((e) => monthOf(e.date) === month)),
  }));
  const earned = roundCents(sumBy(income, (p) => p.net));
  const saved = total(expenses.filter((e) => e.cat === 'savings' || e.cat === 'invest'));
  const start = netWorth(addDays(since, -1));
  const worth = months.map((month) => {
    const end = monthEnd(month);
    return roundCents(netWorth(end < to ? end : to));
  });
  const biggest = largest(purchases, ownShare);
  return {
    year,
    since,
    to,
    isOver: lastDay < clock.today,
    entries: entries.length,
    log: [
      ...expenses.map((e) => ({ kind: e.cat, amount: Math.abs(e.amt), date: e.date })),
      ...income.map((p) => ({ kind: 'income' as const, amount: p.net, date: p.date })),
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ kind, amount }) => ({ kind, amount })),
    earned: {
      total: earned,
      paychecks: income.filter((p) => !isExtra(p)).length,
      other: roundCents(sumBy(income.filter(isExtra), (p) => p.net)),
      tax: roundCents(sumBy(income, (p) => p.tax)),
      months: months.map((month) => ({
        month,
        amount: roundCents(
          sumBy(
            income.filter((p) => monthOf(p.date) === month),
            (p) => p.net,
          ),
        ),
      })),
    },
    spent: {
      total: spent,
      perDay: roundCents(spent / (daysBetween(since, to) + 1)),
      months: byMonth,
      top: largest(
        byMonth.filter((m) => m.amount > 0),
        (m) => m.amount,
      ),
    },
    categories: groupBy(living, (e) => subcategoryName(e) || categoryInfo(e.cat).name)
      .map(([name, list]) => ({ name, amount: total(list) }))
      .filter(({ amount }) => amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, TOP_CATEGORIES),
    shop: favoriteShop(purchases),
    biggest: biggest && {
      name: biggest.desc,
      amount: ownShare(biggest),
      date: biggest.date,
      percent: Math.round((ownShare(biggest) / total(purchases)) * 100),
    },
    quiet: quietDays(purchases, since, to),
    saved,
    netWorth: { start: roundCents(start), end: worth.at(-1)!, points: [roundCents(start), ...worth] },
    stocks: stocksNow(to),
  };
}

export type MoneyType = 'saver' | 'regular' | 'quiet' | 'bigBuy' | 'allRounder';
/** A label for fun: the first that the year's numbers back up. */
export function moneyType({ saved, earned, shop, quiet, biggest }: YearReview): MoneyType {
  if (earned.total > 0 && saved / earned.total >= 0.2) {
    return 'saver';
  }
  if (shop && shop.visits >= 10) {
    return 'regular';
  }
  if (quiet && quiet.days / quiet.of >= 0.6) {
    return 'quiet';
  }
  return biggest && biggest.percent >= 25 ? 'bigBuy' : 'allRounder';
}
