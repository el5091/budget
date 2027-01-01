/* What deserves a warning before it happens: an account about to run short, or a bucket about to run out. */
import { daysBetween } from '../lib/dates.ts';
import { roundCents, sumBy } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { assetAccounts, balanceToday, periodStats } from './balances.ts';
import { isExtra } from './moneyIn.ts';
import { currentPeriod, within } from './period.ts';
import type { Period } from './period.ts';
import { monthPlan, planFor, sharesOf, withPlan } from './plans.ts';
import { isSetAside } from './setAside.ts';
import { isAmountTarget, periodTargets } from './targets.ts';
import type { IsoDate, Paycheck } from './types.ts';
import { comingUp, outlookFor } from './upcoming.ts';
import type { Coming } from './upcoming.ts';

const SHORT_WITHIN_DAYS = 14;
/** Wants is nearly used up when less than this share of it is left. */
const NEARLY_USED = 0.2;
/** With fewer days than this to go, nearly used up is just the end of it. */
const FEWEST_DAYS = 3;
/** Less than this is rounding, not overspending. */
const NOTICEABLE = 1;

export type Alert =
  | { kind: 'short'; account: string; on: IsoDate; needs: number; isGuess?: true }
  /** `later` means the bills still to come do it. */
  | { kind: 'over'; bucket: 'needs' | 'wants'; by: number; later: boolean; isGuess?: true }
  | { kind: 'near'; bucket: 'wants'; left: number; days: number; isGuess?: true };
/** Marks an amount that rests on a bill that varies. */
const ifGuess = (isGuess: boolean) => (isGuess ? { isGuess } : {});

function shortAccounts(coming: Coming[]): Alert[] {
  return assetAccounts().flatMap((account) => {
    const outlook = outlookFor(coming, account.id, balanceToday(account));
    if (!outlook?.shortOn) {
      return [];
    }
    const { shortOn: on, lowest, lowestOn } = outlook;
    const isGuess = coming.some(
      (item) => item.estimated && item.date <= lowestOn && (item.moves[account.id] ?? 0) !== 0,
    );
    return [{ kind: 'short' as const, account: account.name, on, needs: -lowest, ...ifGuess(isGuess) }];
  });
}

/** Paychecks that repeat and are still to come in this budget, and whether the size of each is known. */
function paychecksAhead(coming: Coming[], period: Period) {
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

function bucketAlerts(coming: Coming[], period: Period): Alert[] {
  const isInside = within(period);
  const targets = periodTargets();
  const stats = periodStats(period);
  const { ahead, isKnown } = paychecksAhead(coming, period);
  const paychecks = [...stats.paychecks, ...ahead];
  const hasPay = paychecks.some((p) => !isExtra(p));
  const { total } = monthPlan(paychecks, targets);
  const length = daysBetween(period.from, period.to) + 1;
  const days = daysBetween(clock.today, period.to) + 1;

  return (['needs', 'wants'] as const).flatMap((bucket): Alert[] => {
    const planned = total[bucket];
    if (planned <= 0 || (!(isKnown && hasPay) && !isAmountTarget(targets, bucket))) {
      return [];
    }
    const spent = stats.byBucket[bucket];
    const toCome = coming.filter(
      (item) =>
        item.kind === bucket &&
        item.ref.collection === 'rec' &&
        !isSetAside(item.ref.id) &&
        isInside(item.due ?? item.date),
    );
    const bills = sumBy(toCome, (item) => item.own ?? item.amount ?? 0);
    const guess = ifGuess(toCome.some((item) => item.estimated));
    const left = roundCents(planned - spent - bills);
    if (left <= -NOTICEABLE) {
      const over = roundCents(spent - planned);
      return over >= NOTICEABLE
        ? [{ kind: 'over', bucket, by: over, later: false }]
        : [{ kind: 'over', bucket, by: -left, later: true, ...guess }];
    }
    const share = left / planned;
    const isNear = share < NEARLY_USED && share < days / length && days >= FEWEST_DAYS;
    return bucket === 'wants' && isNear
      ? [{ kind: 'near', bucket, left: Math.max(0, left), days, ...guess }]
      : [];
  });
}

/** Most pressing first. */
export function alerts(): Alert[] {
  const period = currentPeriod();
  const daysLeft = daysBetween(clock.today, period.to);
  return [
    ...shortAccounts(comingUp(records, clock.today, SHORT_WITHIN_DAYS)),
    ...bucketAlerts(
      comingUp(records, clock.today, daysLeft + 1).filter((item) => item.date <= period.to),
      period,
    ),
  ];
}
