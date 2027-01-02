/* Buckets against their targets. */
import { daysBetween } from '../lib/dates.ts';
import { calculate } from '../lib/arithmetic.ts';
import { $, $$, $input, closest } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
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
import { convertTargets, getTargets, isAmountTarget, periodTargets } from '../model/targets.ts';
import type { Targets } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { saveRecord } from '../state/records.ts';
import { drawPaycheckPlans } from './paycheckPlans.ts';
import { perPeriodNote, viewedName } from './period.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';

const RING = { radius: 72, width: 22 };

const rowHtml = ({ key, name, color }: BucketInfo) =>
  `<div class="brow"><div class="t">${chip(color, name)}<span><span class="num" id="b-${key}-a">$0</span> <span class="mute" id="b-${key}-t"></span></span></div>
   <div class="trk"><div class="f" id="b-${key}-f" style="background:${color}"></div><div class="tk" id="b-${key}-k"></div></div>
   <p class="mute" id="b-${key}-n" style="grid-column:1/-1;font-size:14px"></p></div>`;

const usualHtml = ({ key, name, color }: BucketInfo) =>
  `<div class="us">${chip(color, name)}<span class="pct">${stepper(`id="t-${key}" aria-label="${name} target"`, name)}<span class="mute" id="b-${key}-u">%</span></span></div>`;

export function drawPlan(stats: MonthStats) {
  const targets = periodTargets();
  $('#pv [data-s=month]').textContent = viewedName();
  drawRing(stats);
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
  $('#b-sum').textContent = text;
  $('#b-sum').className = isProblem ? 'neg' : 'mute';
  $('#pl-u').textContent = usualNote(targets, month);
}

function drawRing(stats: MonthStats) {
  const around = 2 * Math.PI * RING.radius;
  const circle = (extra: string) =>
    `<circle cx="100" cy="100" r="${RING.radius}" fill="none" stroke-width="${RING.width}" ${extra}/>`;
  let start = 0;
  // a bucket with more refunded than spent has no part in the ring
  const drawn = BUCKETS.filter((b) => stats.byBucket[b.key] > 0);
  const whole = sumBy(drawn, (b) => stats.byBucket[b.key]);
  const parts = drawn.map(({ key, color }) => {
    const length = (stats.byBucket[key] / whole) * around;
    const gap = length > 4 ? 2 : 0;
    const part = circle(
      `stroke="${color}" stroke-dasharray="${length - gap} ${around - length + gap}" stroke-dashoffset="${-start}" transform="rotate(-90 100 100)"`,
    );
    start += length;
    return part;
  });
  $('#donut').innerHTML =
    `${drawn.length ? parts.join('') : circle('stroke="var(--line)"')}<text x="100" y="104" text-anchor="middle" class="d-v">${moneyWhole(stats.spent)}</text><text x="100" y="126" text-anchor="middle" class="d-l">spent</text>`;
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
  part('n').className = isOver && !isWaiting ? 'neg' : 'mute';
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
              : `${moneyWhole(-left)} over target`
            : `${moneyWhole(left)} left, about ${moneyWhole(left / daysLeft())} a day`;
}
const savingNote = (left: number) =>
  left > 0
    ? `${moneyWhole(left)} still to move this ${periodWord()}`
    : `Target hit${left < 0 ? `, ${moneyWhole(-left)} extra` : ''}`;
const daysLeft = () => (isCurrentViewed() ? daysBetween(clock.today, viewedPeriod().to) + 1 : 1);

function summary(targets: Targets, { net, ahead, total, usesUsual }: WholePlan) {
  const about = ahead.length ? 'about ' : '';
  const planned = planTotal(total);
  const percentBuckets = BUCKETS.filter((b) => !isAmountTarget(targets, b.key));
  const allPercent = percentBuckets.length === BUCKETS.length;
  const percent = sumBy(percentBuckets, (b) => targets[b.key]);
  if (usesUsual && allPercent && percent !== 100) {
    return { text: `Targets add up to ${percent}% — adjust to 100%.`, isProblem: true };
  }
  if (!net) {
    const text = allPercent
      ? 'Targets are shares of take-home — add a paycheck to see amounts.'
      : `Flat targets: ${moneyWhole(planned)} a ${periodWord()}. Percent targets fill in once a paycheck is logged.`;
    return { text, isProblem: false };
  }
  if (planned > net + 0.5) {
    const over = moneyWhole(planned - net);
    return { text: `Targets plan ${moneyWhole(planned)} — ${over} more than take-home.`, isProblem: true };
  }
  const spare = net - planned > 0.5 ? ` · ${moneyWhole(net - planned)} unplanned` : '';
  return {
    text: `Targets plan ${about}${moneyWhole(planned)} of ${about}${moneyWhole(net)} take-home${spare}.${ahead.length ? ` Counts ${aheadText(ahead)}.` : ''}`,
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
    toast('Enter a dollar amount for each bucket');
  }
  void saveRecord('cfg', convertTargets(targets, unit, income));
}

export function initPlan() {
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
        toast('Usual plan saved', () => saveRecord('cfg', old));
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
