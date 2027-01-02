/* Dividends of stocks. Most come from a broker's file; one can also be added by hand, before or without a file. */
import { daysBetween } from '../lib/dates.ts';
import { sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { findAccount } from './balances.ts';
import type { Trade } from './types.ts';

/** The key of a dividend typed in here. A line of a file has one made from what it says. */
export const BY_HAND = 'hand';
/** A broker may date the same dividend by when it was announced, paid or settled. */
const NEAR_DAYS = 5;

/** Dividends of one stock, or of all, newest first. */
export const dividendsOf = (symbol?: string) =>
  records.trade
    .filter((t) => t.k === 'div' && (!symbol || t.sym === symbol))
    .sort((a, b) => b.d.localeCompare(a.d));
export const dividendTotal = (symbol?: string, since = '') =>
  sumBy(dividendsOf(symbol), (t) => (t.d >= since ? (t.amt ?? 0) : 0));

/** The money of a dividend added by hand, when it was added to the account too. */
export const cashIdOf = (dividend: Trade) => `dv${dividend.id}`;

/** Lines of a broker's file without the dividends already added here by hand. */
export function withoutAddedByHand<T extends Omit<Trade, 'id' | 'acct'>>(lines: T[], acct: string): T[] {
  const byHand = dividendsOf().filter((t) => t.key === BY_HAND && (t.acct === acct || !findAccount(t.acct)));
  return lines.filter((line) => {
    const match =
      line.k === 'div'
        ? byHand.findIndex(
            (t) =>
              t.sym === line.sym &&
              Math.abs((t.amt ?? 0) - (line.amt ?? 0)) < 0.005 &&
              Math.abs(daysBetween(t.d, line.d)) <= NEAR_DAYS,
          )
        : -1;
    if (match >= 0) {
      byHand.splice(match, 1); // each stands for one line
    }
    return match < 0;
  });
}
