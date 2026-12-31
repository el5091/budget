/* From the lines of a broker's file to what is held now, and how that fits with what is already here. */
import { roundCents, roundShares, sumBy } from '../lib/numbers.ts';
import { holdingValue } from './holdings.ts';
import { fitLots, lotsOf, scaleLots, takeOldest, withLots } from './lots.ts';
import type { FilePosition } from './brokerFile.ts';
import type { Holding, IsoDate, Lot, Trade } from './types.ts';

export type TradeLine = Pick<Trade, 'sym' | 'd' | 'k' | 'sh' | 'amt'>;
export interface Position {
  sh: number;
  /** Paid for what is still held; missing if part of it is unknown. */
  cost?: number;
  lots: Lot[];
  /** Gain already taken by selling. */
  rg: number;
  /** More was sold than bought: the file starts too late. */
  isIncomplete: boolean;
}

const held = (lots: Lot[]) => roundShares(sumBy(lots, (lot) => lot.sh));
/** Undefined if any of it is unknown. */
const costOf = (lots: Lot[]) =>
  lots.every((lot) => lot.c != null) ? roundCents(sumBy(lots, (lot) => lot.c!)) : undefined;

/** What one stock's lines come to, oldest first. */
export function positionFrom(lines: TradeLine[]): Position {
  let lots: Lot[] = [];
  let rg = 0;
  let isIncomplete = false;
  const splitDays = new Set<IsoDate>();
  for (const { d, k, sh, amt } of lines) {
    if (k === 'buy' || k === 'in') {
      lots.push({ d, sh, ...(amt == null ? {} : { c: amt }) });
    } else if (k === 'split') {
      if (splitDays.has(d)) {
        continue; // some brokers write the old shares going and the new ones coming as two lines
      }
      splitDays.add(d);
      const change = sumBy(
        lines.filter((line) => line.k === 'split' && line.d === d),
        (line) => line.sh,
      );
      const before = held(lots);
      if (before > 0 && before + change > 0) {
        lots = scaleLots(lots, (before + change) / before);
      } else {
        isIncomplete = true;
      }
    } else if (k === 'sell' || k === 'out') {
      const before = held(lots);
      if (sh > before + 0.0001) {
        isIncomplete = true;
      }
      const left = takeOldest(lots, sh);
      const [was, now] = [costOf(lots), costOf(left)];
      if (k === 'sell' && was !== undefined && now !== undefined) {
        rg = roundCents(rg + (amt ?? 0) - (was - now));
      }
      lots = left;
    }
  }
  const cost = costOf(lots);
  return { sh: held(lots), ...(cost === undefined ? {} : { cost }), lots, rg, isIncomplete };
}

/** A list of what is held says nothing about days or sales, so those stay as they were. */
export const positionOf = (found: FilePosition, old: Holding | undefined): Position => ({
  sh: found.sh,
  ...(found.cost == null ? {} : { cost: found.cost }),
  lots: old ? fitLots(lotsOf(old), found.sh) : [],
  rg: old?.rg ?? 0,
  isIncomplete: false,
});

interface Fit {
  id: string;
  sym: string;
  name?: string | undefined;
  acct: string;
  /** Price now; 0 if unknown. */
  price: number;
  today: IsoDate;
  /** The account's balance already includes these shares, so it must not move. */
  isCovered: boolean;
  /** Money in the account that is not shares yet, before this one. */
  cash: number;
}
/** The holding to save, and the cash of the account that it used up. */
export function fitPosition(
  old: Holding | undefined,
  position: Position,
  { id, sym, name, acct, price, today, isCovered, cash }: Fit,
): { holding: Holding; used: number } {
  const isHere = !!old && (old.acct ?? '') === acct;
  const before = isHere ? holdingValue(old) : 0;
  const { sh, cost, lots, rg } = position;
  const value = price > 0 ? roundCents(sh * price) : isHere && old.sh === sh ? before : (cost ?? 0);
  const change = roundCents(value - before);
  // shares that went turned into cash there, whatever the balance covered
  const used = change < 0 ? change : isCovered ? Math.min(change, Math.max(0, roundCents(cash))) : 0;
  const { cost: _cost, ...rest } = old ?? { id, sym, since: today, in: isCovered };
  const holding: Holding = {
    ...rest,
    acct,
    sh,
    base: old && old.sh === sh ? (old.base ?? value) : value,
    off: roundCents((isHere ? (old.off ?? 0) : 0) + used),
    ...(rg ? { rg } : {}),
    ...(cost === undefined ? {} : { cost }),
    ...(name && !old?.name ? { name } : {}),
  };
  return { holding: withLots(holding, lots), used };
}

export type Change = 'new' | 'count' | 'sold' | 'details' | 'same' | 'incomplete';
export function changeBetween(old: Holding | undefined, position: Position): Change {
  if (position.isIncomplete) {
    return 'incomplete';
  }
  if (!old) {
    return 'new';
  }
  if (position.sh === 0) {
    return 'sold';
  }
  if (Math.abs(old.sh - position.sh) > 0.0001) {
    return 'count';
  }
  const details = (cost: number | undefined, lots: Lot[]) =>
    JSON.stringify([cost, lots.map((l) => [l.d, l.sh, l.c])]);
  return details(old.cost, lotsOf(old)) === details(position.cost, position.lots) ? 'same' : 'details';
}
