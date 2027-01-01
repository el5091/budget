import { roundCents, roundToTotal, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { BUCKETS, perBucket } from './buckets.ts';
import { periodsPerMonth } from './period.ts';
import type { Bucket, Targets } from './types.ts';

export const TARGETS_ID = 'targets';

export const getTargets = (): Targets => ({
  ...perBucket((b) => b.startPercent),
  ...(records.cfg.find((c) => c.id === TARGETS_ID) as Partial<Targets> | undefined),
  id: TARGETS_ID,
});
export const isAmountTarget = (targets: Targets, bucket: Bucket) => targets[`m_${bucket}`] === 'amt';

/** The targets for one budget: dollars are saved for a month, which can be more than one budget or part of one. */
export function periodTargets(): Targets {
  const targets = getTargets();
  const amount = (b: Bucket) =>
    isAmountTarget(targets, b) ? roundCents(targets[b] / periodsPerMonth()) : targets[b];
  return { ...targets, ...perBucket(({ key }) => amount(key)) };
}

/** A target in dollars, given the take-home it is a share of. */
export const targetAmount = (targets: Targets, bucket: Bucket, income: number) =>
  isAmountTarget(targets, bucket) ? targets[bucket] : (income * targets[bucket]) / 100;

export const unitFields = (unit: 'pct' | 'amt') =>
  Object.fromEntries(BUCKETS.map((b) => [`m_${b.key}`, unit])) as Pick<Targets, `m_${Bucket}`>;

/** Turns every target into dollars, or into percent. Switching there and back changes nothing. */
export function convertTargets(targets: Targets, unit: 'pct' | 'amt', income: number): Targets {
  const isAmount = (b: Bucket) => isAmountTarget(targets, b);
  const { was, ...current } = targets;
  if (unit === 'amt') {
    const exact = BUCKETS.map(({ key }) => (isAmount(key) ? targets[key] : (income * targets[key]) / 100));
    const planned = sumBy(exact, (x) => x);
    // rounding each on its own could plan a little more than there is
    const isAll = Math.abs(planned - income) < 0.5;
    const whole = isAll ? roundToTotal(exact, Math.floor(income)) : exact.map(Math.round);
    const amt = perBucket(({ key }) => whole[BUCKETS.findIndex((b) => b.key === key)]!);
    const pct = perBucket(({ key }) =>
      isAmount(key) ? (income ? Math.round((targets[key] / income) * 100) : 0) : targets[key],
    );
    return { ...current, ...amt, ...unitFields('amt'), was: { pct, amt } };
  }

  const untouched =
    was?.pct && was.amt && BUCKETS.every(({ key }) => isAmount(key) && was.amt[key] === targets[key]);
  if (untouched) {
    return { ...current, ...was.pct, ...unitFields('pct') };
  }
  const base = income || sumBy(BUCKETS, ({ key }) => targets[key]);
  if (!base) {
    return { ...current, ...unitFields('pct') };
  }
  const exact = BUCKETS.map(({ key }) => (isAmount(key) ? (targets[key] / base) * 100 : targets[key]));
  const total = sumBy(exact, (x) => x);
  const whole = Math.abs(total - 100) < 0.5 ? roundToTotal(exact, 100) : exact.map(Math.round);
  const pct = Object.fromEntries(BUCKETS.map(({ key }, i) => [key, Math.min(100, whole[i]!)]));
  return { ...current, ...(pct as Record<Bucket, number>), ...unitFields('pct') };
}
