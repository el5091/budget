import { roundCents, sumBy } from '../lib/numbers.ts';
import { accountName } from './balances.ts';

/* a paycheck may be split: `split` lists what goes elsewhere, and `to` gets the rest */
export const amountPaidTo = (p, id) =>
  (p.split || []).reduce(
    (s, x) => s + (x.to === id ? +x.amt || 0 : 0),
    p.to === id ? (+p.net || 0) - sumBy(p.split || [], 'amt') : 0,
  );

export const paycheckAccountNames = (p) =>
  [p.to, ...(p.split || []).map((x) => x.to)].map(accountName).filter(Boolean).join(' + ');

export const splitAmounts = (split, net) =>
  (split || []).map((x) => ({
    to: x.to,
    amt: x.pct != null ? roundCents((net * x.pct) / 100) : +x.amt || 0,
  }));
