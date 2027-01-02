/* Plan: what went to Needs, Wants, Savings and Investments, against their targets. */
import { daysBetween } from '../lib/dates.ts';
import { calculate } from '../lib/arithmetic.ts';
import { $, $$, $input, closest } from '../lib/dom.ts';
import { moneyWhole, startsUpper } from '../lib/format.ts';
import { clamp, roundCents, sumBy, toNumber } from '../lib/numbers.ts';
import { planningIncome } from '../model/balances.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, barPercent, chip } from '../model/buckets.ts';
import type { BucketInfo } from '../model/buckets.ts';
import { isCurrentViewed, periodWord, periodsPerMonth, viewedPeriod } from '../model/period.ts';
import { aheadText, wholePlan } from '../model/payAhead.ts';
import type { WholePlan } from '../model/payAhead.ts';
import { planTotal } from '../model/plans.ts';
import type { MonthPlan } from '../model/plans.ts';
import { TARGETS_ID, convertTargets, getTargets, isAmountTarget, periodTargets } from '../model/targets.ts';
import type { Targets } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { setupProgress } from '../state/setupProgress.ts';
import { showPart } from './parts.ts';
import { drawPaycheckPlans } from './paycheckPlans.ts';
import { perPeriodNote, viewedName } from './period.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';

const rowHtml = ({ key, name, color }: BucketInfo) =>
  `<div class="brow"><div class="t">${chip(color, name)}<span><span class="num" id="b-${key}-a">$0</span> <span class="mute" id="b-${key}-t"></span></span></div>
   <div class="trk"><div class="f" id="b-${key}-f" style="background:${color}"></div><div class="tk" id="b-${key}-k"></div></div>
   <p class="mute sm" id="b-${key}-n" style="grid-column:1/-1"></p></div>`;

const usualHtml = ({ key, name, color }: BucketInfo) =>
  `<div class="us">${chip(color, name)}<span class="pct">${stepper(`id="t-${key}" aria-label="How much goes to ${name}"`, name)}<span class="mute" id="b-${key}-u">%</span></span></div>`;

/** Says once where the split comes from, to someone who was never asked about it. */
function drawStartingSplit() {
  const isOwn = records.cfg.some((c) => c.id === TARGETS_ID);
  $('#pl-st').hidden = isOwn || !setupProgress().since;
  $('#pl-stt').textContent =
    `Your plan starts at ${BUCKETS.map((b) => b.startPercent).join(' / ')}, a common split. Change it below, or keep it.`;
}

export function drawPlan(stats: MonthStats) {
  drawStartingSplit();
  const targets = periodTargets();
  $('#pv [data-s=month]').textContent = $('#b-h').textContent = viewedName();
  const month = wholePlan(viewedPeriod(), stats);
  for (const bucket of BUCKETS) {
    const isAmount = isAmountTarget(targets, bucket.key);
    drawRow(bucket, stats.byBucket[bucket.key], month.net > 0 || isAmount ? month.total[bucket.key] : null, {
      isAbout: !isAmount && month.ahead.length > 0,
      isWaiting: !isAmount && !month.isKnown,
    });
    drawUsual(bucket, getTargets());
  }
  drawPaycheckPlans(stats, month);
  for (const button of $$('.seg button')) {
    const isOn = BUCKETS.every((b) => isAmountTarget(targets, b.key) === (button.dataset.m === 'amt'));
    button.setAttribute('aria-pressed', String(isOn));
  }
  const { text, isProblem } = summary(targets, month);
  for (const line of [$('#b-sum'), $('#pl-sum')]) {
    line.textContent = text;
    line.className = isProblem ? 'neg' : 'mute';
  }
  $('#pl-u').textContent = usualNote(targets, month);
}

function drawUsual({ key }: BucketInfo, targets: Targets) {
  const input = $input(`#t-${key}`);
  const isAmount = isAmountTarget(targets, key);
  if (document.activeElement !== input) {
    input.value = String(targets[key]);
  }
  input.max = isAmount ? '' : '100';
  $(`#b-${key}-u`).textContent = isAmount ? '$' : '%';
}
function usualNote(targets: Targets, { usesUsual }: MonthPlan) {
  const isAmount = BUCKETS.some((b) => isAmountTarget(targets, b.key));
  const what = isAmount
    ? `Dollars for a whole month, shared by its paychecks.${perPeriodNote()}`
    : 'How to split every paycheck that has no plan of its own.';
  return usesUsual
    ? what
    : `${what} Each paycheck this ${periodWord()} has its own, so this is for later ones.`;
}

/** `target` is null when it cannot be told yet: a share of a budget without a paycheck. */
function drawRow(
  { key, accountType }: BucketInfo,
  spent: number,
  target: number | null,
  /** Pay still to come: counted in the target, or of a size nobody knows yet. */
  { isAbout, isWaiting }: { isAbout: boolean; isWaiting: boolean },
) {
  const part = (name: string) => $(`#b-${key}-${name}`);
  part('a').textContent = moneyWhole(spent);
  part('t').textContent = target === null ? '' : `of ${isAbout ? 'about ' : ''}${moneyWhole(target)}`;
  // a full bar is the target; past it, the bar is all that was spent and the tick marks the target
  const isPast = target !== null && spent > target;
  part('f').style.width = `${barPercent(spent, target)}%`;
  part('k').style.left = isPast ? `calc(${(target / spent) * 100}% - 1px)` : '';
  part('k').hidden = !isPast || !target;

  const left = (target ?? 0) - spent;
  const isOver = target !== null && !accountType && roundCents(left) < 0;
  part('n').className = isOver && !isWaiting ? 'neg sm' : 'mute sm';
  part('n').textContent =
    target === null
      ? 'Add a paycheck to see what this comes to, or switch to $ amounts.'
      : !target && !spent
        ? 'Nothing planned'
        : accountType
          ? savingNote(left)
          : isOver
            ? isWaiting
              ? 'Waiting for your next paycheck'
              : `${moneyWhole(-left)} over plan`
            : `${moneyWhole(left)} left, about ${moneyWhole(left / daysLeft())} a day`;
}
const savingNote = (left: number) =>
  left > 0
    ? `${moneyWhole(left)} still to move this ${periodWord()}`
    : `Plan met${left < 0 ? `, ${moneyWhole(-left)} extra` : ''}`;
const daysLeft = () => (isCurrentViewed() ? daysBetween(clock.today, viewedPeriod().to) + 1 : 1);

function summary(targets: Targets, { net, ahead, total, usesUsual }: WholePlan) {
  const about = ahead.length ? 'about ' : '';
  const planned = planTotal(total);
  const percentBuckets = BUCKETS.filter((b) => !isAmountTarget(targets, b.key));
  const allPercent = percentBuckets.length === BUCKETS.length;
  const percent = sumBy(percentBuckets, (b) => targets[b.key]);
  if (usesUsual && allPercent && percent !== 100) {
    return { text: `Your split adds up to ${percent}%. Make it 100%.`, isProblem: true };
  }
  if (!net) {
    const text = allPercent
      ? 'Your split is in percent. Add a paycheck to see amounts.'
      : `${moneyWhole(planned)} a ${periodWord()} in fixed amounts. Percentages fill in once you add a paycheck.`;
    return { text, isProblem: false };
  }
  if (planned > net + 0.5) {
    const over = moneyWhole(planned - net);
    return {
      text: `Your plan is ${moneyWhole(planned)}, ${over} more than your take-home.`,
      isProblem: true,
    };
  }
  const spare = net - planned;
  const plan =
    spare > 0.5
      ? startsUpper(
          `${about}${moneyWhole(planned)} of ${about}${moneyWhole(net)} take-home is planned. ${moneyWhole(spare)} is not.`,
        )
      : `All of your take-home is planned: ${about}${moneyWhole(net)}.`;
  return {
    text: `${plan}${ahead.length ? ` Counts ${aheadText(ahead)}.` : ''}`,
    isProblem: false,
  };
}

/** % or $ for every target at once. */
function setUnits(unit: 'pct' | 'amt') {
  const targets = getTargets();
  if (BUCKETS.every((b) => isAmountTarget(targets, b.key) === (unit === 'amt'))) {
    return;
  }
  const income = planningIncome() * periodsPerMonth(); // dollar targets are saved for a month
  if (unit === 'amt' && !income) {
    toast('Enter a dollar amount for each');
  }
  void saveRecord('cfg', convertTargets(targets, unit, income));
}

export function initPlan() {
  $('#b-ch').addEventListener('click', () => {
    showPart('plans');
    scrollTo(0, 0);
  });
  $('#pl-keep').addEventListener('click', () => {
    void saveRecord('cfg', getTargets());
    toast('Saved how you split your pay');
  });
  $('#bars').innerHTML = BUCKETS.map(rowHtml).join('');
  $('#usual').innerHTML = BUCKETS.map(usualHtml).join('');
  for (const { key } of BUCKETS) {
    const input = $input(`#t-${key}`);
    input.addEventListener('change', () => {
      const targets = getTargets();
      if (calculate(input.value) === null) {
        input.value = String(targets[key]); // emptied by accident: 0 has to be typed
        return;
      }
      const value = Math.max(0, toNumber(input.value));
      targets[key] = isAmountTarget(targets, key) ? roundCents(value) : clamp(value, 0, 100);
      const old = getTargets();
      if (targets[key] !== old[key]) {
        void saveRecord('cfg', targets);
        toast('Saved how you split your pay', () => saveRecord('cfg', old));
      }
    });
  }
  document.addEventListener('click', (event) => {
    const button = closest(event, '.seg button');
    if (button) {
      setUnits(button.dataset.m === 'amt' ? 'amt' : 'pct');
    }
  });
}
