/* Budgets by month or by payday: how one is called, the choice on Plan, and the offer on Overview. */
import { daysBetween, monthName, shortDate, yearOf } from '../lib/dates.ts';
import { $, $$, $button, $select, optionHtml, setHtml } from '../lib/dom.ts';
import { isExtra, nameOfPay } from '../model/moneyIn.ts';
import {
  ANY_PAYCHECK,
  PERIOD_ID,
  followedRule,
  isByPay,
  isCurrentViewed,
  isNextKnown,
  payRules,
  periodWord,
  periodsPerMonth,
  savedPeriod,
  scheduledPeriod,
  viewNext,
  viewedPeriod,
} from '../model/period.ts';
import type { Period } from '../model/period.ts';
import { FREQUENCIES } from '../model/schedule.ts';
import type { Frequency, PeriodSettings, RepeatingPaycheck } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, isLoaded, records, saveRecord } from '../state/records.ts';
import { toast } from './toast.ts';

const FAR_DAYS = 300;
/** Said of pay in general, so not "1st & 15th" as for something that repeats. */
const PAID: [Frequency, string][] = [
  ['weekly', 'Every week'],
  ['biweekly', 'Every 2 weeks'],
  ['semi', 'Twice a month'],
  ['monthly', 'Every month'],
];

const rangeText = ({ from, to, isOpen }: Period) =>
  isOpen ? `Since ${shortDate(from)}` : `${shortDate(from)} – ${shortDate(to)}`;
/** Without the year, the same days of last year would be read as these. */
const needsYear = ({ to }: Period) => Math.abs(daysBetween(to, clock.today)) > FAR_DAYS;
/** "Jan 2027" or "Dec 24 – Jan 6", with the year when it is long ago or far ahead. */
export function periodName(period = viewedPeriod()) {
  return isByPay()
    ? `${rangeText(period)}${needsYear(period) ? `, ${yearOf(period.to)}` : ''}`
    : `${monthName(period.from)} ${yearOf(period.from)}`;
}
/** "This month", "This pay period", or its name when it is another. */
export const viewedName = () => (isCurrentViewed() ? `This ${periodWord()}` : periodName());

const frequencyOf = (rule: RepeatingPaycheck) => FREQUENCIES[rule.freq].name.toLowerCase();

/** The header, the words on the page that say "this month", and the choice itself. */
export function drawPeriod() {
  const period = viewedPeriod();
  const word = periodWord();
  const label = $('#mlabel');
  label.classList.toggle('pd', isByPay());
  if (isByPay()) {
    const old = needsYear(period) ? ` ’${yearOf(period.to).slice(2)}` : '';
    const end = period.isOpen ? 'now' : shortDate(period.to);
    setHtml(label, `<span>${shortDate(period.from)} –</span> <span>${end}${old}</span>`);
  } else {
    const year = yearOf(period.from);
    setHtml(
      label,
      `${monthName(period.from)} <span class="yl">${year}</span><span class="ys">’${year.slice(2)}</span>`,
    );
  }
  $('#prev').setAttribute('aria-label', `Previous ${word}`);
  $('#next').setAttribute('aria-label', `Next ${word}`);
  $button('#next').disabled = !!period.isOpen && !isNextKnown();
  for (const element of $$('[data-tp]')) {
    element.textContent = `this ${word}`;
  }
  drawChoice();
}

function drawChoice() {
  const rules = payRules();
  const rule = followedRule();
  $select('#pr-by').value = savedPeriod()?.by === 'pay' ? 'pay' : 'month';
  $('#pr-rw').hidden = !isByPay() || !rules.length;
  setHtml(
    $('#pr-r'),
    rules.map((r) => optionHtml(r.id, `${nameOfPay(r.t)}, ${frequencyOf(r)}`)).join('') +
      optionHtml(ANY_PAYCHECK, 'Every paycheck I log'),
  );
  $select('#pr-r').value = rule?.id ?? ANY_PAYCHECK;
  $('#pr-ew').hidden = !isByPay() || !!rule;
  $select('#pr-e').value = savedPeriod()?.every ?? '';
  $('#pr-n').textContent = choiceNote(rule);
}
function choiceNote(rule: RepeatingPaycheck | null) {
  if (savedPeriod()?.by !== 'pay') {
    return 'Each budget is one calendar month.';
  }
  if (!isByPay()) {
    return 'Add your paycheck first. Until then, each budget is one calendar month.';
  }
  if (!isNextKnown()) {
    return 'Say how often you are paid, so this budget ends the day before your next paycheck.';
  }
  return rule
    ? 'Each budget starts on payday and ends the day before the next. Trends and Year in review stay by month.'
    : 'Each budget starts with a paycheck you log and lasts until the next. Trends and Year in review stay by month.';
}
/** What dollar targets for a month come to in one budget. */
export const perPeriodNote = () =>
  isByPay() && Math.abs(periodsPerMonth() - 1) > 0.05
    ? ` $1,000 a month is about $${Math.round(1000 / periodsPerMonth()).toLocaleString('en-US')} in each pay period.`
    : '';

const howOften = (rule: RepeatingPaycheck) =>
  rule.freq === 'semi' ? 'on the 1st and 15th' : frequencyOf(rule);
/** How many paychecks have to be logged first: a newcomer has enough to take in. */
const ENOUGH_PAYCHECKS = 2;
/** Offered once to someone with a repeating paycheck, unless it comes on the 1st of the month anyway. */
export function drawPeriodOffer() {
  const rule = followedRule();
  const isMonth = rule?.freq === 'monthly' && (rule.day || 1) === 1;
  const logged = records.pay.filter((p) => !isExtra(p) && p.date <= clock.today).length;
  const isShown = !!rule && !isMonth && logged >= ENOUGH_PAYCHECKS && isLoaded() && !savedPeriod();
  $('#prc').hidden = !isShown;
  $('#prc-n').textContent = isShown
    ? `You are paid ${howOften(rule)}. This one would run ${rangeText(scheduledPeriod(rule, clock.today))}.`
    : '';
}

function choose(change: Omit<PeriodSettings, 'id'>, message: string) {
  const before = savedPeriod();
  clock.viewed = clock.today;
  void saveRecord('cfg', { ...change, id: PERIOD_ID });
  toast(message, async () => {
    clock.viewed = clock.today;
    if (before) {
      await saveRecord('cfg', before);
    } else {
      deleteRecord('cfg', PERIOD_ID);
    }
  });
}
function chooseBy(by: PeriodSettings['by']) {
  const { rule, every } = savedPeriod() ?? {};
  const message = by === 'month' ? 'Your budget runs by month' : 'Your budget runs from payday to payday';
  choose({ by, ...(rule ? { rule } : {}), ...(every ? { every } : {}) }, message);
}

export function initPeriod(redraw: () => void) {
  for (const [selector, direction] of [
    ['#prev', -1],
    ['#next', 1],
  ] as const) {
    $(selector).addEventListener('click', () => {
      viewNext(direction);
      redraw();
    });
  }
  $('#pr-by').addEventListener('change', () => chooseBy($select('#pr-by').value === 'pay' ? 'pay' : 'month'));
  $('#pr-r').addEventListener('change', () =>
    choose(
      { ...savedPeriod(), by: 'pay', rule: $select('#pr-r').value },
      'Your budget follows that paycheck',
    ),
  );
  setHtml(
    $('#pr-e'),
    `<option value="">It varies</option>${PAID.map(([value, name]) => optionHtml(value, name)).join('')}`,
  );
  $('#pr-e').addEventListener('change', () => {
    const { every: _old, ...rest } = savedPeriod()!;
    const every = $select('#pr-e').value as Frequency | '';
    choose({ ...rest, ...(every ? { every } : {}) }, 'Saved');
  });
  $('#prc-y').addEventListener('click', () => chooseBy('pay'));
  $('#prc-x').addEventListener('click', () => chooseBy('month'));
}
