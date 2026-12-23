import { sumBy } from '../lib/numbers.ts';
import { isLiability } from './accountTypes.ts';
import { BUCKETS, BUCKET_BY_KEY } from './buckets.ts';
import { marketChange } from './holdings.ts';
import { amountPaidTo } from './paychecks.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';

export function balanceOf(a, upto) {
  const g = isLiability(a) ? -1 : 1,
    ok = (d) => !upto || (d && d <= upto);
  let b = +a.open || 0;
  for (const p of records.pay) if (ok(p.date)) b += g * amountPaidTo(p, a.id);
  for (const e of records.exp)
    if (ok(e.date)) {
      if (e.from === a.id) b -= g * (+e.amt || 0);
      if (e.to === a.id) b += g * (+e.amt || 0);
    }
  for (const o of records.owed) if (o.paid && o.to === a.id && ok(o.paidDate)) b += g * (+o.amt || 0);
  return isLiability(a) ? b : b + marketChange(a.id, upto);
}

export const netWorth = (upto) =>
  records.acct.reduce((s, a) => s + (isLiability(a) ? -1 : 1) * balanceOf(a, upto), 0);

export function monthStats(mo) {
  const P = records.pay.filter((p) => p.date && p.date.slice(0, 7) === mo),
    E = records.exp.filter((e) => e.date && e.date.slice(0, 7) === mo && BUCKET_BY_KEY[e.cat]);
  const by = {};
  for (const c of BUCKETS)
    by[c.k] = sumBy(
      E.filter((e) => e.cat === c.k),
      'amt',
    );
  return {
    P,
    E,
    g: sumBy(P, 'gross'),
    t: sumBy(P, 'tax'),
    n: sumBy(P, 'net'),
    by,
    sp: BUCKETS.reduce((s, c) => s + by[c.k], 0),
  };
}

export const viewedMonthStats = () => monthStats(clock.month);

export const accountName = (id) => records.acct.find((a) => a.id === id)?.name || '';

export const defaultAccountId = () => {
  const c = {};
  for (const e of records.exp)
    if (e.from && !isLiability(records.acct.find((a) => a.id === e.from))) c[e.from] = (c[e.from] || 0) + 1;
  const top = Object.keys(c)
    .filter((id) => records.acct.some((a) => a.id === id))
    .sort((x, y) => c[y] - c[x])[0];
  return (
    top ||
    (
      [...records.acct]
        .filter((a) => a.type === 'checking')
        .sort((x, y) => String(x.name).localeCompare(String(y.name)))[0] ||
      records.acct.find((a) => !isLiability(a)) ||
      {}
    ).id ||
    ''
  );
};

export const assetAccounts = () => records.acct.filter((a) => !isLiability(a));
