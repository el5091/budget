/* How much was put into retirement accounts this year, next to what the IRS allows. */
import { yearOf } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { amountPaidTo } from './paychecks.ts';
import type { AccountPlan } from './types.ts';

/** For people under 50 (IRS Notice 2026-66 for 2027). Add each new year; without one nothing is shown. */
const LIMITS: Record<string, { ira: number; work: number }> = {
  2026: { ira: 7500, work: 24_500 },
  2027: { ira: 7500, work: 25_500 },
};
/** Both kinds of IRA share one limit. */
const GROUPS: { key: 'ira' | 'work'; name: string; plans: AccountPlan[] }[] = [
  { key: 'ira', name: 'IRAs, Roth and traditional together', plans: ['roth', 'ira'] },
  { key: 'work', name: '401(k) or 403(b)', plans: ['401k'] },
];

export function yearlyLimits(year: string) {
  const limits = LIMITS[year];
  if (!limits) {
    return [];
  }
  return GROUPS.flatMap(({ key, name, plans }) => {
    const ids = records.acct.filter((a) => a.plan && plans.includes(a.plan)).map((a) => a.id);
    if (!ids.length) {
      return [];
    }
    // money that only moves between them, and what the account itself earned, was not put in
    const moved = records.exp.filter(
      (e) => yearOf(e.date) === year && ids.includes(e.to) && !ids.includes(e.from),
    );
    const paid = records.pay.filter((p) => yearOf(p.date) === year && !p.extra);
    const put = sumBy(moved, (e) => e.amt) + sumBy(ids, (id) => sumBy(paid, (p) => amountPaidTo(p, id)));
    return [{ name, put: roundCents(put), limit: limits[key] }];
  });
}
