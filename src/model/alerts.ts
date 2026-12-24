/* What deserves a warning before it happens: an account about to run short, or a bucket about to run out. */
import { dayOf, monthEnd, monthOf } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { assetAccounts, balanceToday, monthStats } from './balances.ts';
import { monthPlan, planFor, sharesOf, withPlan } from './plans.ts';
import { getTargets, isAmountTarget } from './targets.ts';
import type { IsoDate, Paycheck } from './types.ts';
import { comingUp, outlookFor } from './upcoming.ts';
import type { Coming } from './upcoming.ts';

const SHORT_WITHIN_DAYS = 14;
/** Wants is nearly used up when less than this share of it is left. */
const NEARLY_USED = 0.2;
/** With fewer days than this to go, nearly used up is just the end of the month. */
const FEWEST_DAYS = 3;
const LONGEST_MONTH = 31;
/** Less than this is rounding, not overspending. */
const NOTICEABLE = 1;

export type Alert =
  | { kind: 'short'; account: string; on: IsoDate; needs: number }
  /** `later` means the bills still to come do it. */
  | { kind: 'over'; bucket: 'needs' | 'wants'; by: number; later: boolean }
  | { kind: 'near'; bucket: 'wants'; left: number; days: number };

function shortAccounts(coming: Coming[]): Alert[] {
  return assetAccounts().flatMap((account) => {
    const outlook = outlookFor(coming, account.id, balanceToday(account));
    return outlook?.shortOn
      ? [{ kind: 'short', account: account.name, on: outlook.shortOn, needs: -outlook.lowest } as const]
      : [];
  });
}

/** Paychecks that repeat and are still to come this month; null when the size of one is not known. */
function paychecksAhead(coming: Coming[]): Paycheck[] | null {
  const ahead: Paycheck[] = [];
  for (const { kind, ref, amount, date } of coming) {
    const rule = records.rec.find((r) => r.id === ref.id);
    if (kind !== 'pay' || rule?.kind !== 'pay') {
      continue; // one dated ahead is already among the month's paychecks
    }
    if (amount === null) {
      return null;
    }
    const plan = rule.t.plan && planFor(sharesOf(rule.t.plan, rule.t.net), amount);
    ahead.push(withPlan({ ...rule.t, id: ref.id, date, net: amount }, plan));
  }
  return ahead;
}

function bucketAlerts(coming: Coming[]): Alert[] {
  const month = monthOf(clock.today);
  const targets = getTargets();
  const stats = monthStats(month);
  const ahead = paychecksAhead(coming);
  const { total } = monthPlan([...stats.paychecks, ...(ahead ?? [])], targets);
  const lastDay = dayOf(monthEnd(month));
  const days = lastDay - dayOf(clock.today) + 1;

  return (['needs', 'wants'] as const).flatMap((bucket): Alert[] => {
    const planned = total[bucket];
    if (planned <= 0 || (!ahead && !isAmountTarget(targets, bucket))) {
      return [];
    }
    const spent = stats.byBucket[bucket];
    const bills = sumBy(coming, (item) =>
      item.kind === bucket && item.ref.collection === 'rec' && monthOf(item.due ?? item.date) === month
        ? (item.amount ?? 0)
        : 0,
    );
    const left = roundCents(planned - spent - bills);
    if (left <= -NOTICEABLE) {
      const over = roundCents(spent - planned);
      return [{ kind: 'over', bucket, by: over >= NOTICEABLE ? over : -left, later: over < NOTICEABLE }];
    }
    const share = left / planned;
    const isNear = share < NEARLY_USED && share < days / lastDay && days >= FEWEST_DAYS;
    return bucket === 'wants' && isNear ? [{ kind: 'near', bucket, left: Math.max(0, left), days }] : [];
  });
}

/** Most pressing first. */
export function alerts(): Alert[] {
  const endOfMonth = monthEnd(monthOf(clock.today));
  return [
    ...shortAccounts(comingUp(records, clock.today, SHORT_WITHIN_DAYS)),
    ...bucketAlerts(comingUp(records, clock.today, LONGEST_MONTH).filter((item) => item.date <= endOfMonth)),
  ];
}
