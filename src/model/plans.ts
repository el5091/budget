/* What each paycheck is meant for. A paycheck without a plan of its own follows the usual targets; the month's
   targets are the plans of its paychecks added up. */
import { roundCents, roundShares, roundToTotal, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { BUCKETS, perBucket } from './buckets.ts';
import { isAmountTarget, targetAmount } from './targets.ts';
import type { Paycheck, Plan, Saved, SavedPlan, Targets } from './types.ts';

export const planTotal = (plan: Plan) => sumBy(BUCKETS, (b) => plan[b.key]);

export interface MonthPlan {
  /** The month's targets, in dollars. */
  total: Plan;
  /** One plan for each paycheck, in the same order. */
  plans: Plan[];
  /** Whether the usual targets still decide anything. */
  usesUsual: boolean;
}
/**
 * Percent targets take their share of each paycheck that has no plan. Dollar targets are for the whole budget,
 * so those paychecks share what the planned ones leave over, by size.
 */
export function monthPlan(paychecks: Paycheck[], targets: Targets): MonthPlan {
  const planned = paychecks.filter((p) => p.plan);
  const usualNet = sumBy(paychecks, (p) => (p.plan ? 0 : p.net));
  const usesUsual = planned.length < paychecks.length || !paychecks.length;
  const usual = perBucket(({ key }) => {
    if (!usesUsual) {
      return 0;
    }
    const target = targetAmount(targets, key, usualNet);
    const taken = isAmountTarget(targets, key) ? sumBy(planned, (p) => p.plan![key]) : 0;
    return Math.max(0, target - taken);
  });
  const plans = paychecks.map((p) => {
    const share = usualNet ? p.net / usualNet : 0;
    return p.plan ?? wholeCents(perBucket(({ key }) => usual[key] * share));
  });
  const total = perBucket(({ key }) => usual[key] + sumBy(planned, (p) => p.plan![key]));
  return { total, plans, usesUsual };
}

/** Rounds to cents without gaining or losing one overall. */
function wholeCents(plan: Plan): Plan {
  const cents = BUCKETS.map((b) => roundCents(plan[b.key] * 100));
  const rounded = roundToTotal(cents, Math.round(sumBy(cents, (x) => x)));
  return perBucket((bucket) => rounded[BUCKETS.indexOf(bucket)]! / 100);
}

/** The shares of a paycheck that a plan makes, to save it for checks of any size. */
export const sharesOf = (plan: Plan, net: number): Plan =>
  perBucket(({ key }) => (net ? roundShares((plan[key] / net) * 100) : 0));
/** A saved plan in dollars, for a paycheck of this size. */
export const planFor = (shares: Plan, net: number): Plan =>
  wholeCents(perBucket(({ key }) => (net * shares[key]) / 100));

const isSame = (a: Plan, b: Plan) => BUCKETS.every(({ key }) => Math.abs(a[key] - b[key]) < 0.015);
/** The saved plan these amounts come from, if they still match one. */
export const matchingPlan = (plan: Plan | undefined, net: number, saved: SavedPlan[]) =>
  plan && saved.find((s) => isSame(planFor(s, net), plan));

/** Puts a plan on something, or takes it off. */
export function withPlan<T extends { plan?: Plan }>(entry: T, plan: Plan | undefined): T {
  const { plan: _old, ...rest } = entry;
  return (plan ? { ...rest, plan } : rest) as T;
}

export const SAVED_PLAN_PREFIX = 'plan_';
export const isSavedPlan = (setting: Saved): setting is SavedPlan => setting.id.startsWith(SAVED_PLAN_PREFIX);
export const savedPlans = () => records.cfg.filter(isSavedPlan).sort((a, b) => a.name.localeCompare(b.name));
