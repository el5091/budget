/* Shares and account balances. A holding is worth shares × price. `off` is the part of the account's typed-in
   balance that those shares account for, so balance = entries + (value − off): adding shares you already had
   changes nothing, and market moves do. Selling lowers `off` by the money received, which leaves that money in
   the account as cash. `base` is the value when added (stands in for `cost` when that is unknown); `rg` is gain
   already taken by selling. */
import { formatShares } from '../lib/format.ts';
import { roundCents, roundPrice, roundShares, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { lotsAfterRecount, lotsOf, takeOldest, undatedShares, withLots } from './lots.ts';
import type { DailySnapshot, Holding, IsoDate, LatestPrices, MarketRecord, Quote } from './types.ts';

export const LATEST_PRICES_ID = 'last';

const isLatest = (record: MarketRecord): record is LatestPrices => 'q' in record;
export const latestPrices = () => records.mkt.filter(isLatest).find((r) => r.id === LATEST_PRICES_ID);
export const dailySnapshots = () => records.mkt.filter((r): r is DailySnapshot => !isLatest(r));

export function quoteFor(symbol: string): Quote | null {
  const quotes = latestPrices()?.q;
  const quote = quotes && Object.hasOwn(quotes, symbol) ? quotes[symbol] : undefined;
  return quote && quote.p > 0 ? quote : null;
}
/** Yesterday's closing price, or the current one if that is unknown. */
export const previousPrice = (quote: Quote) => quote.pc || quote.p;

export const ownedHoldings = () => records.hold.filter((h) => !h.watch);
/** On the list right now: shares not all sold, or watched. */
export const isListed = (h: Holding) => h.watch === true || h.sh > 0;
export const listedSymbols = () => [...new Set(records.hold.filter(isListed).map((h) => h.sym))].sort();

/** Compared with: a fund that follows the 500 largest US companies. */
export const INDEX = 'SPY';
/** Only purchases with a day and a price paid can be compared. */
export const isComparable = (h: Holding) => h.sh > 0 && lotsOf(h).some((lot) => lot.c != null);

export function holdingValue(h: Holding) {
  if (!(h.sh > 0)) {
    return 0;
  }
  const quote = quoteFor(h.sym);
  return roundCents(quote ? h.sh * quote.p : (h.base ?? 0));
}
const paidFor = (h: Holding) => h.cost ?? h.base ?? 0;
export const holdingGain = (h: Holding) => holdingValue(h) - paidFor(h) + (h.rg ?? 0);
/** What the shares gained since they were bought, for those whose price paid is known. */
export function gainSinceBought(holdings: Holding[]) {
  const known = holdings.filter((h) => h.cost != null);
  const paid = sumBy(known, (h) => h.cost!);
  return {
    paid,
    gain: sumBy(known, holdingValue) - paid,
    unknown: holdings.filter((h) => h.cost == null).map((h) => h.sym),
  };
}
/** How far the market moved this holding away from the balance that was typed in. */
export const holdingDrift = (h: Holding) => holdingValue(h) - (h.off ?? 0);

const heldIn = (accountId: string) => ownedHoldings().filter((h) => h.acct === accountId);
export const sharesValue = (accountId: string) => sumBy(heldIn(accountId), holdingValue);

/** What the market added to an account's balance, now or at the end of an earlier day. */
export function marketChange(accountId: string, upTo?: IsoDate) {
  if (!upTo || upTo >= clock.today) {
    return sumBy(heldIn(accountId), holdingDrift);
  }
  let latest: DailySnapshot | null = null;
  for (const snapshot of dailySnapshots()) {
    if (snapshot.d <= upTo && (!latest || snapshot.d > latest.d)) {
      latest = snapshot;
    }
  }
  return latest && Object.hasOwn(latest.a, accountId) ? latest.a[accountId]! : 0;
}

export const costPerShare = (h: Holding) => (h.cost != null ? roundPrice(h.cost / h.sh) : null);

export interface HoldingEdit {
  shares: number;
  costPerShare: number;
  sellShares: number;
  sellPrice: number;
}
/** A corrected count or cost, or a sale. */
export function editHolding(old: Holding, edit: HoldingEdit): { error: string } | { holding: Holding } {
  if (!(edit.shares > 0)) {
    return { error: 'Shares must be more than zero. To close it out, fill in the sale instead.' };
  }
  if (edit.sellShares > edit.shares) {
    return { error: `You only have ${formatShares(edit.shares)} to sell.` };
  }
  if (edit.sellShares > 0 && !(edit.sellPrice > 0)) {
    return { error: 'Enter the price you sold at.' };
  }

  // A new count on the day it was added is a typing fix, so the balance stays. Later it is real (reinvested
  // dividends, a split), so the balance moves and what you paid does not.
  const isTypingFix = old.since === clock.today;
  const ratio = edit.shares / old.sh;
  let { cost, base = 0, off = 0, rg = 0 } = old;
  if (isTypingFix) {
    base = roundCents(base * ratio);
    if (old.in && ratio !== 1) {
      off = roundCents(off + (edit.shares - old.sh) * (quoteFor(old.sym)?.p ?? 0));
    }
  }
  if (!(edit.costPerShare > 0)) {
    cost = undefined;
  } else if (edit.costPerShare !== costPerShare(old) || (isTypingFix && ratio !== 1)) {
    cost = roundCents(edit.shares * edit.costPerShare);
  }

  let sh = edit.shares;
  let lots = lotsAfterRecount(old, sh);
  const [only] = lotsOf(old);
  if (only && lotsOf(old).length === 1 && !undatedShares(old)) {
    lots = [{ d: only.d, sh, ...(cost == null ? {} : { c: cost }) }]; // one purchase: the two always agree
  }
  if (edit.sellShares > 0) {
    // the ones without a day are taken to be the oldest
    const undated = undatedShares({ ...old, sh, lots });
    lots = takeOldest(lots, Math.max(0, edit.sellShares - undated));
    const sold = edit.sellShares / sh;
    const received = roundCents(edit.sellShares * edit.sellPrice);
    rg = roundCents(rg + received - (cost ?? base) * sold);
    cost = cost == null ? undefined : roundCents(cost * (1 - sold));
    base = roundCents(base * (1 - sold));
    off = roundCents(off - received);
    sh = roundShares(sh - edit.sellShares);
  }
  const { cost: _cost, ...rest } = old;
  return { holding: withLots({ ...rest, sh, base, off, rg, ...(cost == null ? {} : { cost }) }, lots) };
}
