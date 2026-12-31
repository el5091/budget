/* Past prices, and what they say about the shares held now. Days are ISO dates; within a day, seconds. */
import { DAY_MS, addDays, isIsoDate, parseDate } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { quoteFor } from './holdings.ts';
import { lotsOf, undatedShares } from './lots.ts';
import type { Holding, IsoDate, PriceHistory } from './types.ts';

/** When, and the price then. */
export type PricePoint<T extends string | number = string | number> = [at: T, price: number];

const dayNumber = (day: IsoDate) => Math.round(parseDate(day).getTime() / DAY_MS);
const shortPrice = (price: number) => Number(price < 10 ? price.toPrecision(5) : price.toFixed(2));
/** Older than this, one price a week is enough, which keeps the record small. */
const DAILY_DAYS = 740;

/** Keeps what looks like a price; the answer comes from outside. */
export function readPoints(found: unknown, isDays: boolean): PricePoint[] {
  const list = Array.isArray(found) ? (found as unknown[]) : [];
  const isPoint = (item: unknown): item is PricePoint =>
    Array.isArray(item) &&
    (isDays ? isIsoDate(item[0]) : Number.isFinite(item[0])) &&
    typeof item[1] === 'number' &&
    item[1] > 0;
  return list.filter(isPoint).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function packHistory(all: PricePoint<IsoDate>[]): Pick<PriceHistory, 's' | 'o' | 'p'> {
  const recent = addDays(all.at(-1)![0], -DAILY_DAYS);
  const points = all.filter(([day], i) => i === 0 || day >= recent || parseDate(day).getDay() === 5);
  const days = points.map(([day]) => dayNumber(day));
  return {
    s: points[0]![0],
    o: days.map((day, i) => day - (days[i - 1] ?? days[0]!)),
    p: points.map(([, price]) => shortPrice(price)),
  };
}
export function unpackHistory({ s, o, p }: PriceHistory): PricePoint<IsoDate>[] {
  let day = s;
  return p.map((price, i) => {
    day = o[i] ? addDays(day, o[i]) : day;
    return [day, price];
  });
}

/** The price at that moment: the last one before it, or the first one there is. */
export function priceAt<T extends string | number>(points: PricePoint<T>[], at: T): number {
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle]![0] <= at) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return points[low]![1];
}

/** Shares held on a day. Those without a purchase day count all along. */
export function sharesOn(h: Holding, day: IsoDate) {
  const dated = lotsOf(h).filter((lot) => lot.d <= day);
  return sumBy(dated, (lot) => lot.sh) + undatedShares(h);
}

export interface ValuePoint {
  at: string | number;
  value: number;
}
/** What today's shares were worth over time, each counted from the day it was bought. */
export function valueOver(
  holdings: Holding[],
  pricesOf: (symbol: string) => PricePoint[],
  sharesAt: (h: Holding, at: string | number) => number,
): ValuePoint[] {
  const all = holdings.map((h) => ({ h, prices: pricesOf(h.sym) })).filter(({ prices }) => prices.length);
  const moments = [...new Set(all.flatMap(({ prices }) => prices.map(([at]) => at)))].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return moments.map((at) => ({
    at,
    value: roundCents(sumBy(all, ({ h, prices }) => sharesAt(h, at) * priceAt(prices, at))),
  }));
}

/** What was put in after one day and up to another, which is not a gain. */
export function boughtBetween(
  holdings: Holding[],
  pricesOf: (symbol: string) => PricePoint[],
  after: IsoDate,
  upTo: IsoDate,
) {
  return sumBy(holdings, (h) => {
    const prices = pricesOf(h.sym);
    if (!prices.length) {
      return 0;
    }
    const bought = lotsOf(h).filter((lot) => lot.d > after && lot.d <= upTo);
    return sumBy(bought, (lot) => lot.c ?? lot.sh * priceAt(prices, lot.d));
  });
}

export interface Comparison {
  paid: number;
  yours: number;
  index: number;
  /** Shares left out: no day, no price paid, or bought before the index prices start. */
  isPartial: boolean;
}
/** The same money put into an index fund on the same days. */
export function compareWithIndex(holdings: Holding[], index: PricePoint<IsoDate>[], indexNow: number) {
  const result: Comparison = { paid: 0, yours: 0, index: 0, isPartial: false };
  const start = index[0]?.[0];
  for (const h of holdings) {
    const now = quoteFor(h.sym)?.p;
    for (const { d, sh, c } of lotsOf(h)) {
      if (!start || !now || !c || d < start) {
        result.isPartial = true;
        continue;
      }
      result.paid += c;
      result.yours += sh * now;
      result.index += (c / priceAt(index, d)) * indexNow;
    }
    result.isPartial ||= undatedShares(h) > 0;
  }
  return result;
}

/** At most this many, evenly spread, always with the first and the last. */
export function thinOut<T>(items: T[], most: number): T[] {
  if (items.length <= most) {
    return items;
  }
  const step = (items.length - 1) / (most - 1);
  return Array.from({ length: most }, (_, i) => items[Math.round(i * step)]!);
}
