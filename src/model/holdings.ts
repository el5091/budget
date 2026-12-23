import { formatShares } from '../lib/format.ts';
import { roundCents } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';

/* Shares and account balances. A holding is worth shares × price. `off` is the part of the account's typed-in balance
   that those shares account for, so balance = entries + (value − off): adding shares you already had changes nothing,
   and market moves do. Selling lowers `off` by the money received, which leaves that money in the account as cash.
   `base` is the value when added (stands in for `cost` when that is unknown); `rg` is gain already taken by selling. */
export const latestPrices = () => records.mkt.find((x) => x.id === 'last');

export const quoteFor = (s) => {
  const q = (latestPrices() || {}).q;
  return q && Object.hasOwn(q, s) && q[s].p > 0 ? q[s] : null;
};

export const ownedHoldings = () => records.hold.filter((h) => !h.watch);

export const holdingValue = (h) => {
  const q = quoteFor(h.sym);
  return !(h.sh > 0) ? 0 : roundCents(q ? h.sh * q.p : +h.base || 0);
};

export const holdingGain = (h) => holdingValue(h) - (h.cost != null ? +h.cost : +h.base || 0) + (+h.rg || 0);

export const sharesValue = (id) =>
  ownedHoldings().reduce((s, h) => s + (h.acct === id ? holdingValue(h) : 0), 0);

export function marketChange(id, upto) {
  if (!upto || upto >= clock.today)
    return ownedHoldings().reduce((s, h) => s + (h.acct === id ? holdingValue(h) - (+h.off || 0) : 0), 0);
  let m = null;
  for (const x of records.mkt) if (x.d && x.d <= upto && (!m || x.d > m.d)) m = x;
  return m && Object.hasOwn(m.a, id) ? +m.a[id] : 0;
}

/* a corrected count, cost or price, or a sale */
export function editHolding(o, v) {
  if (!(v.sh > 0)) return 'Shares must be more than zero. To close it out, fill in the sale instead.';
  if (v.sell > v.sh) return `You only have ${formatShares(v.sh)} to sell.`;
  if (v.sell > 0 && !(v.sellp > 0)) return 'Enter the price you sold at.';
  // a new count on the day it was added is a typing fix, so the balance stays; later it is real (reinvested dividends, a split), so the balance moves and what you paid does not
  const q = quoteFor(o.sym),
    n = { ...o, sh: v.sh },
    k = v.sh / o.sh,
    fix = o.since === clock.today,
    same = o.cost != null && v.cps === +(o.cost / o.sh).toFixed(4);
  if (fix) {
    n.base = roundCents((+o.base || 0) * k);
    if (o.in && k !== 1) n.off = roundCents((+o.off || 0) + (v.sh - o.sh) * (q ? q.p : 0));
  }
  if (!(v.cps > 0)) delete n.cost;
  else if (!same || (fix && k !== 1)) n.cost = roundCents(v.sh * v.cps);
  if (v.sell > 0) {
    const f = v.sell / n.sh,
      got = roundCents(v.sell * v.sellp);
    n.rg = roundCents((+n.rg || 0) + got - (n.cost != null ? n.cost : n.base) * f);
    if (n.cost != null) n.cost = roundCents(n.cost * (1 - f));
    n.base = roundCents(n.base * (1 - f));
    n.off = roundCents((+n.off || 0) - got);
    n.sh = +(n.sh - v.sell).toFixed(6);
  }
  return n;
}
