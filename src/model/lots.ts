/* When shares were bought. A holding's `lots` are the purchases with a known day; what they do not cover has none.
   Sales use up the oldest shares first, as brokers do unless told otherwise. */
import { addDays, parseDate, toIsoDate } from '../lib/dates.ts';
import { roundCents, roundShares, sumBy } from '../lib/numbers.ts';
import type { Holding, IsoDate, Lot } from './types.ts';

/** A larger change in the number of shares is taken for a split, which changes every purchase alike. */
const SPLIT_FROM = 1.5;

const byDay = (a: Lot, b: Lot) => a.d.localeCompare(b.d);
export const lotsOf = (h: Holding) => h.lots ?? [];
const datedShares = (lots: Lot[]) => roundShares(sumBy(lots, (lot) => lot.sh));
export const undatedShares = (h: Holding) => Math.max(0, roundShares(h.sh - datedShares(lotsOf(h))));

const part = (lot: Lot, shares: number): Lot => ({
  ...lot,
  sh: roundShares(shares),
  ...(lot.c == null ? {} : { c: roundCents((lot.c * shares) / lot.sh) }),
});
export const scaleLots = (lots: Lot[], factor: number): Lot[] =>
  lots.map((lot) => ({ ...lot, sh: roundShares(lot.sh * factor) }));

/** What is left once this many shares are gone, oldest first. */
export function takeOldest(lots: Lot[], shares: number): Lot[] {
  let toGo = shares;
  const left: Lot[] = [];
  for (const lot of [...lots].sort(byDay)) {
    const taken = Math.min(lot.sh, toGo);
    toGo = roundShares(toGo - taken);
    if (roundShares(lot.sh - taken) > 0) {
      left.push(taken > 0 ? part(lot, lot.sh - taken) : lot);
    }
  }
  return left;
}
/** Purchases never cover more shares than there are. */
export const fitLots = (lots: Lot[], shares: number) =>
  takeOldest(lots, Math.max(0, roundShares(datedShares(lots) - shares)));

/** The purchases after the number of shares was corrected by hand. */
export function lotsAfterRecount(h: Holding, shares: number): Lot[] {
  const lots = lotsOf(h);
  const ratio = shares / h.sh;
  if (ratio >= SPLIT_FROM || ratio <= 1 / SPLIT_FROM) {
    return scaleLots(lots, ratio);
  }
  return fitLots(lots, shares);
}

export const withLots = <T extends Holding>(h: T, lots: Lot[]): T => {
  const { lots: _old, ...rest } = h;
  return (lots.length ? { ...rest, lots: [...lots].sort(byDay) } : rest) as T;
};

/** Gives one purchase another day. Index −1 is what has no day yet; an empty day takes the day away. */
export function setLotDay(h: Holding, index: number, day: IsoDate | ''): Holding {
  const lots = [...lotsOf(h)];
  const old = lots[index];
  if (index >= 0 && !old) {
    return h;
  }
  if (old) {
    lots.splice(index, 1);
  }
  if (!day) {
    return withLots(h, lots);
  }
  if (old) {
    return withLots(h, [...lots, { ...old, d: day }]);
  }
  const shares = undatedShares(h);
  const known = lots.every((lot) => lot.c != null) && h.cost != null;
  const paid = known ? roundCents(h.cost! - sumBy(lots, (lot) => lot.c!)) : null;
  return withLots(h, [...lots, { d: day, sh: shares, ...(paid !== null && paid >= 0 ? { c: paid } : {}) }]);
}

/** The first day shares count as held for more than a year, which lowers the US tax on a gain. */
export function longTermFrom(bought: IsoDate): IsoDate {
  const day = parseDate(bought);
  day.setFullYear(day.getFullYear() + 1);
  return addDays(toIsoDate(day), 1);
}
