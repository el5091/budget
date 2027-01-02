/* Paychecks that are still to come. A budget that is paid in parts is planned as a whole: rent on the 1st is not
   overspending when the second check is on its way. */
import { daysBetween, shortDate } from '../lib/dates.ts';
import { sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import type { MonthStats } from './balances.ts';
import { within } from './period.ts';
import type { Period } from './period.ts';
import { monthPlan, planFor, sharesOf, withPlan } from './plans.ts';
import type { MonthPlan } from './plans.ts';
import { periodTargets } from './targets.ts';
import type { Paycheck } from './types.ts';
import { comingUp } from './upcoming.ts';

export interface PayAhead {
  ahead: Paycheck[];
  /** Whether the size of each is known. */
  isKnown: boolean;
}
/** Paychecks that repeat and are still to come in a budget. None for one that is over. */
export function payAhead(
  period: Period,
  coming = comingUp(records, clock.today, Math.max(0, daysBetween(clock.today, period.to))),
): PayAhead {
  const isInside = within(period);
  const ahead: Paycheck[] = [];
  let isKnown = true;
  for (const { kind, ref, amount, date, due, extra } of coming) {
    const rule = records.rec.find((r) => r.id === ref.id);
    if (kind !== 'pay' || rule?.kind !== 'pay' || !isInside(due ?? date)) {
      continue; // one dated ahead is already among its paychecks
    }
    if (extra === 'kept' || (extra && amount === null)) {
      continue;
    }
    isKnown &&= amount !== null;
    const { plan, net } = rule.t;
    // without a usual amount a plan has no shares to go by
    const planned = plan && net > 0 && amount ? planFor(sharesOf(plan, net), amount) : undefined;
    ahead.push(withPlan({ ...rule.t, id: ref.id, date, net: amount ?? 0 }, planned));
  }
  return { ahead, isKnown };
}

export interface WholePlan extends MonthPlan, PayAhead {
  /** Take-home, with what is still to come. */
  net: number;
}
/** What a budget plans once all its pay is there. Pay of an unknown size is left out. */
export function wholePlan(period: Period, { paychecks, net }: MonthStats): WholePlan {
  const pay = payAhead(period);
  const ahead = pay.ahead.filter((p) => p.net > 0);
  const plan = monthPlan([...paychecks, ...ahead], periodTargets());
  return { ...plan, ...pay, ahead, net: net + sumBy(ahead, (p) => p.net) };
}
/** "the paycheck due Jan 22", for a sentence. */
export const aheadText = (ahead: Paycheck[]) =>
  ahead.length === 1
    ? `the paycheck due ${shortDate(ahead[0]!.date)}`
    : `${ahead.length} paychecks still to come`;
