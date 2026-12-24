/* Buckets against their targets. */
import { dayOf, monthEnd } from '../lib/dates.ts';
import { calculate } from '../lib/arithmetic.ts';
import { $, $$, $input, closest } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { clamp, roundCents, sumBy, toNumber } from '../lib/numbers.ts';
import { planningIncome } from '../model/balances.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, chip } from '../model/buckets.ts';
import type { BucketInfo } from '../model/buckets.ts';
import { convertTargets, getTargets, isAmountTarget, targetAmount } from '../model/targets.ts';
import type { Targets } from '../model/types.ts';
import { clock, isThisMonth } from '../state/clock.ts';
import { saveRecord } from '../state/records.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';

const RING = { radius: 72, width: 22 };

const rowHtml = ({ key, name, color }: BucketInfo) =>
  `<div class="brow"><div class="t">${chip(color, name)}<span><span class="num" id="b-${key}-a">$0</span> <span class="mute" id="b-${key}-t"></span></span></div>
   <div class="pct">${stepper(`id="t-${key}" aria-label="${name} target"`, name)}<span class="mute" id="b-${key}-u">%</span></div>
   <div class="trk"><div class="f" id="b-${key}-f" style="background:${color}"></div><div class="tk" id="b-${key}-k"></div></div>
   <p class="mute" id="b-${key}-n" style="grid-column:1/-1;font-size:14px"></p></div>`;

export function drawPlan(stats: MonthStats) {
  const targets = getTargets();
  drawRing(stats);
  const amounts = BUCKETS.map((b) => targetAmount(targets, b.key, stats.net));
  const longest = Math.max(1, ...amounts, ...BUCKETS.map((b) => stats.byBucket[b.key]));
  BUCKETS.forEach((bucket, i) => drawRow(bucket, targets, stats, amounts[i]!, longest));
  for (const button of $$('.seg button')) {
    const isOn = BUCKETS.every((b) => isAmountTarget(targets, b.key) === (button.dataset.m === 'amt'));
    button.setAttribute('aria-pressed', String(isOn));
  }
  const { text, isProblem } = summary(
    targets,
    stats,
    sumBy(amounts, (x) => x),
  );
  $('#b-sum').textContent = text;
  $('#b-sum').className = isProblem ? 'neg' : 'mute';
}

function drawRing(stats: MonthStats) {
  const around = 2 * Math.PI * RING.radius;
  const circle = (extra: string) =>
    `<circle cx="100" cy="100" r="${RING.radius}" fill="none" stroke-width="${RING.width}" ${extra}/>`;
  let start = 0;
  const parts = BUCKETS.filter((b) => stats.byBucket[b.key]).map(({ key, color }) => {
    const length = (stats.byBucket[key] / stats.spent) * around;
    const gap = length > 4 ? 2 : 0;
    const part = circle(
      `stroke="${color}" stroke-dasharray="${length - gap} ${around - length + gap}" stroke-dashoffset="${-start}" transform="rotate(-90 100 100)"`,
    );
    start += length;
    return part;
  });
  $('#donut').innerHTML =
    `${stats.spent ? parts.join('') : circle('stroke="var(--line)"')}<text x="100" y="104" text-anchor="middle" class="d-v">${moneyWhole(stats.spent)}</text><text x="100" y="126" text-anchor="middle" class="d-l">spent</text>`;
}

function drawRow(bucket: BucketInfo, targets: Targets, stats: MonthStats, target: number, longest: number) {
  const { key } = bucket;
  const part = (name: string) => $(`#b-${key}-${name}`);
  const input = $input(`#t-${key}`);
  const isAmount = isAmountTarget(targets, key);
  const hasTarget = isAmount || stats.net > 0;
  const spent = stats.byBucket[key];
  if (document.activeElement !== input) {
    input.value = String(targets[key]);
  }
  input.max = isAmount ? '' : '100';
  part('u').textContent = isAmount ? '$' : '%';
  part('a').textContent = moneyWhole(spent);
  part('t').textContent = hasTarget ? `of ${moneyWhole(target)}${isAmount ? ' flat' : ''}` : '';
  part('f').style.width = `${(spent / longest) * 100}%`;
  part('k').style.left = `calc(${(target / longest) * 100}% - 1px)`;
  part('k').style.display = hasTarget ? '' : 'none';

  const left = target - spent;
  const isOver = hasTarget && !bucket.accountType && left < 0;
  part('n').className = isOver ? 'neg' : 'mute';
  part('n').textContent = !hasTarget
    ? 'Add a paycheck to see what this comes to, or switch to $ amounts.'
    : bucket.accountType
      ? savingNote(left)
      : isOver
        ? `${moneyWhole(-left)} over target`
        : `${moneyWhole(left)} left — about ${moneyWhole(left / daysLeft())} a day`;
}
const savingNote = (left: number) =>
  left > 0
    ? `${moneyWhole(left)} still to move this month`
    : `Target hit${left < 0 ? `, ${moneyWhole(-left)} extra` : ''}`;
const daysLeft = () => (isThisMonth() ? dayOf(monthEnd(clock.month)) - dayOf(clock.today) + 1 : 1);

function summary(targets: Targets, { net }: MonthStats, planned: number) {
  const percentBuckets = BUCKETS.filter((b) => !isAmountTarget(targets, b.key));
  const allPercent = percentBuckets.length === BUCKETS.length;
  const percent = sumBy(percentBuckets, (b) => targets[b.key]);
  if (allPercent && percent !== 100) {
    return { text: `Targets add up to ${percent}% — adjust to 100%.`, isProblem: true };
  }
  if (!net) {
    const text = allPercent
      ? 'Targets are shares of take-home — add a paycheck to see amounts.'
      : `Flat targets: ${moneyWhole(planned)} a month. Percent targets fill in once a paycheck is logged.`;
    return { text, isProblem: false };
  }
  if (planned > net + 0.5) {
    const over = moneyWhole(planned - net);
    return { text: `Targets plan ${moneyWhole(planned)} — ${over} more than take-home.`, isProblem: true };
  }
  const spare = net - planned > 0.5 ? ` · ${moneyWhole(net - planned)} unplanned` : '';
  return {
    text: `Targets plan ${moneyWhole(planned)} of ${moneyWhole(net)} take-home${spare}.`,
    isProblem: false,
  };
}

/** % or $ for every target at once. */
function setUnits(unit: 'pct' | 'amt') {
  const targets = getTargets();
  if (BUCKETS.every((b) => isAmountTarget(targets, b.key) === (unit === 'amt'))) {
    return;
  }
  const income = planningIncome();
  if (unit === 'amt' && !income) {
    toast('Enter a dollar amount for each bucket');
  }
  void saveRecord('cfg', convertTargets(targets, unit, income));
}

export function initPlan() {
  $('#bars').innerHTML = BUCKETS.map(rowHtml).join('');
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
      void saveRecord('cfg', targets);
    });
  }
  document.addEventListener('click', (event) => {
    const button = closest(event, '.seg button');
    if (button) {
      setUnits(button.dataset.m === 'amt' ? 'amt' : 'pct');
    }
  });
}
