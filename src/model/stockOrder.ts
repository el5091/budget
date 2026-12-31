/* The order of the lists on the Invest page. */
import { records } from '../state/records.ts';
import { holdingValue, previousPrice, quoteFor } from './holdings.ts';
import { lotsOf } from './lots.ts';
import type { Holding, InvestSettings, StockSort } from './types.ts';

const INVEST_ID = 'invest';
export const investSettings = () =>
  (records.cfg.find((c) => c.id === INVEST_ID) ?? { id: INVEST_ID }) as InvestSettings;

export const STOCK_SORTS: { key: StockSort; name: string; startsUp?: boolean }[] = [
  { key: 'worth', name: 'Worth' },
  { key: 'day', name: 'Change today' },
  { key: 'gain', name: 'Change since you bought' },
  { key: 'name', name: 'Name', startsUp: true },
  { key: 'bought', name: 'Day you bought', startsUp: true },
];

/** As a share of what it was, so a large holding does not always win. */
const VALUES: Record<Exclude<StockSort, 'name'>, (h: Holding) => number | string | null> = {
  worth: (h) => (h.watch ? (quoteFor(h.sym)?.p ?? null) : holdingValue(h)),
  day: (h) => {
    const quote = quoteFor(h.sym);
    return quote ? quote.p / previousPrice(quote) : null;
  },
  gain: (h) => (h.cost ? holdingValue(h) / h.cost : null),
  bought: (h) => lotsOf(h)[0]?.d ?? null,
};
/** A sorted copy. What has no value for this comes last, whichever way it goes. */
export function inOrder(holdings: Holding[], { sort = 'worth', up = false }: InvestSettings) {
  const way = up ? 1 : -1;
  const byName = (a: Holding, b: Holding) => (a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0);
  return [...holdings].sort((a, b) => {
    if (sort === 'name') {
      return way * byName(a, b);
    }
    const [x, y] = [VALUES[sort](a), VALUES[sort](b)];
    if (x === null || y === null) {
      return Number(x === null) - Number(y === null) || byName(a, b);
    }
    return (x < y ? -way : x > y ? way : 0) || byName(a, b);
  });
}
