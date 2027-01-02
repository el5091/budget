// Which days make one budget, for every way of being paid: no gaps, no overlaps, one payday in each.
import { addDays, daysBetween } from '../src/lib/dates.ts';
import { alerts } from '../src/model/alerts.ts';
import { periodStats, planningIncome, viewedStats } from '../src/model/balances.ts';
import { currentPeriod, followedRule, isByPay, isCurrentViewed, isNextKnown, monthPeriod, payRules, periodAfter, periodBefore, periodOf, periodsPerMonth, viewNext, viewedPeriod } from '../src/model/period.ts';
import { safeToSpend } from '../src/model/safeToSpend.ts';
import { scheduledBetween } from '../src/model/schedule.ts';
import { breakdown } from '../src/model/subcategories.ts';
import { periodTargets } from '../src/model/targets.ts';
import { clock } from '../src/state/clock.ts';
import { records } from '../src/state/records.ts';

let count = 0;
let failed = 0;
function eq(name, got, want) {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
}
const span = ({ from, to }) => `${from} ${to}`;
const rule = (freq, start, more = {}) => ({ id: 'job', kind: 'pay', freq, start, day: Number(start.slice(8)), active: true, t: { src: 'Work', gross: 2000, tax: 400, net: 1600, to: 'chk' }, ...more });
const pay = (date, net = 1600, more = {}) => ({ id: `p${date}${net}`, date, src: 'Work', gross: net, tax: 0, net, to: 'chk', ...more });
function set({ rules = [], paid = [], by = 'pay', follow, today = '2027-01-01' } = {}) {
  clock.today = clock.viewed = today;
  records.rec = rules;
  records.pay = paid;
  records.exp = [];
  records.cfg = by ? [{ id: 'period', by, ...(follow ? { rule: follow } : {}) }] : [];
}
/** Walks day by day: each budget ends the day before the next begins, and every day agrees on its own. */
function problems(from, days) {
  let bad = 0;
  let current = periodOf(from);
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    if (day > current.to) {
      const next = periodOf(day);
      if (next.from !== addDays(current.to, 1) || span(periodBefore(next)) !== span(current) || span(periodAfter(current)) !== span(next)) bad++;
      current = next;
    }
    if (span(periodOf(day)) !== span(current) || day < current.from) bad++;
  }
  return bad;
}

set({ by: null, rules: [rule('biweekly', '2026-12-24')] });
eq('months unless chosen', [span(currentPeriod()), isByPay(), periodsPerMonth()], ['2027-01-01 2027-01-31', false, 1]);
set({});
eq('no sign of pay: months', [span(currentPeriod()), isByPay()], ['2027-01-01 2027-01-31', false]);

set({ rules: [rule('biweekly', '2026-12-24')] });
eq('every 2 weeks, across new year', span(currentPeriod()), '2026-12-24 2027-01-06');
eq('the next', span(periodAfter(currentPeriod())), '2027-01-07 2027-01-20');
eq('before the rule began', span(periodOf('2026-12-01')), '2026-11-26 2026-12-09');
set({ rules: [rule('weekly', '2026-12-04')] });
eq('Fridays', span(currentPeriod()), '2027-01-01 2027-01-07');
set({ rules: [rule('weekly', '2026-12-04', { adj: true })] });
eq('Friday is a holiday: starts on Thursday', [span(currentPeriod()), span(periodBefore(currentPeriod()))], ['2026-12-31 2027-01-07', '2026-12-24 2026-12-30']);
set({ rules: [rule('semi', '2026-12-01')] });
eq('1st and 15th', [span(currentPeriod()), span(periodAfter(currentPeriod()))], ['2027-01-01 2027-01-14', '2027-01-15 2027-01-31']);
set({ rules: [rule('monthly', '2026-12-25')] });
eq('the 25th', span(currentPeriod()), '2026-12-25 2027-01-24');
set({ rules: [rule('monthly', '2026-10-31')] });
eq('the 31st in a short month', span(periodOf('2027-03-01')), '2027-02-28 2027-03-30');

// when the money really came
const two = rule('biweekly', '2026-12-24');
set({ rules: [two], paid: [pay('2026-12-23', 1600, { id: 'rjob_20261224', rec: 'job' })] });
eq('came a day early', [span(currentPeriod()), periodBefore(currentPeriod()).to], ['2026-12-23 2027-01-06', '2026-12-22']);
set({ rules: [two], paid: [pay('2026-12-26')] });
eq('logged by hand, two days late', span(currentPeriod()), '2026-12-26 2027-01-06');
set({ rules: [two], paid: [pay('2026-12-26', 90, { src: 'Side job' })] });
eq('another job does not move it', span(currentPeriod()), '2026-12-24 2027-01-06');
set({ rules: [rule('biweekly', '2027-01-07')], paid: [pay('2026-12-23', 1500, { src: 'Old name' })] });
eq('before the rule, whatever it was called', span(currentPeriod()), '2026-12-23 2027-01-06');
set({ rules: [two], paid: [pay('2026-12-25', 50, { extra: 'plan', src: 'Work' })] });
eq('a gift is not payday', span(currentPeriod()), '2026-12-24 2027-01-06');

// two jobs
const small = rule('weekly', '2026-12-29', { id: 'small', t: { ...two.t, src: 'Cafe', net: 200 } });
set({ rules: [small, two] });
eq('the one that pays most', [followedRule().id, payRules().map((r) => r.id)], ['job', ['job', 'small']]);
set({ rules: [small, two], follow: 'small' });
eq('or the chosen one', span(currentPeriod()), '2026-12-29 2027-01-04');
set({ rules: [small, { ...two, active: false }], follow: 'job' });
eq('a paused one passes it on', followedRule().id, 'small');

// no schedule
const uneven = [pay('2026-11-10'), pay('2026-11-28', 1400), pay('2026-12-19', 2000)];
set({ paid: uneven });
eq('from one logged check to the next', [span(periodOf('2026-11-30')), currentPeriod()], ['2026-11-28 2026-12-18', { from: '2026-12-19', to: '2027-01-08', isOpen: true }]);
set({ paid: uneven, today: '2027-02-20' });
eq('never ends before today', currentPeriod().to, '2027-02-20');
set({ paid: [...uneven, pay('2026-12-30', 60), pay('2026-12-20', 1500)] });
eq('small checks and the same payday twice', currentPeriod().from, '2026-12-19');
set({ rules: [two], paid: uneven, follow: 'any' });
eq('chosen over a schedule', [followedRule(), currentPeriod().from], [null, '2026-12-19']);

const jobs = {
  weekly: [rule('weekly', '2026-12-04', { adj: true })],
  biweekly: [rule('biweekly', '2026-12-25', { adj: true })],
  semi: [rule('semi', '2026-12-01', { adj: true })],
  'monthly on the 1st': [rule('monthly', '2026-12-01', { adj: true })],
  'monthly on the 31st': [rule('monthly', '2026-12-31', { adj: true })],
};
for (const [name, rules] of Object.entries(jobs)) {
  const paid = scheduledBetween(rules[0], '2026-08-01', '2027-01-01').map((d, i) => pay(addDays(d, (i % 3) - 1), 1600 + i));
  set({ rules, paid });
  eq(`${name}: no gaps or overlaps in two years`, problems('2026-02-01', 730), 0);
  const counts = paid.slice(1).map((p) => periodStats(periodOf(p.date)).paychecks.length);
  eq(`${name}: one check in each`, counts.every((n) => n === 1), true);
}
const say = (every) => { records.cfg[0].every = every; return [span(currentPeriod()), currentPeriod().isOpen ?? false, isNextKnown()]; };
set({ paid: [pay('2026-12-24')] });
eq('one check says nothing about the next', isNextKnown(), false);
eq('every two weeks', [say('biweekly'), span(periodAfter(currentPeriod())), Math.round(periodsPerMonth() * 100)], [['2026-12-24 2027-01-06', false, true], '2027-01-07 2027-01-20', 217]);
eq('weekly, twice a month, monthly', ['weekly', 'semi', 'monthly'].map(say), [['2026-12-24 2027-01-01', true, true], ['2026-12-24 2027-01-07', false, true], ['2026-12-24 2027-01-23', false, true]]);
for (const every of ['weekly', 'biweekly', 'semi', 'monthly']) {
  say(every);
  eq(`one check, ${every}: no gaps or overlaps`, problems('2026-02-01', 730), 0);
}
say('biweekly');
records.pay.push(pay('2027-01-08'));
clock.today = clock.viewed = '2027-01-09';
eq('the next check starts its own', [span(periodOf('2026-12-30')), span(currentPeriod())], ['2026-12-24 2027-01-07', '2027-01-08 2027-01-21']);
set({ paid: uneven });
eq('irregular: no gaps or overlaps', problems('2026-02-01', 730), 0);
set({ paid: [pay('2026-12-19')] });
eq('a single check: no gaps or overlaps', problems('2026-02-01', 730), 0);
set({ by: 'month', paid: uneven });
eq('months: no gaps or overlaps', [problems('2026-02-01', 730), span(periodOf('2028-02-10'))], [0, '2028-02-01 2028-02-29']);

// moving around
set({ rules: [two] });
viewNext(-1);
eq('back', [span(viewedPeriod()), isCurrentViewed()], ['2026-12-10 2026-12-23', false]);
viewNext(1);
eq('and forward to today', [clock.viewed, isCurrentViewed()], ['2027-01-01', true]);

// what is added up
const spend = (date, amt, cat = 'needs', sub = 'Groceries') => ({ id: `e${date}${amt}`, date, desc: 'x', amt, cat, sub, from: 'chk', to: '' });
set({ rules: [two], paid: [pay('2026-12-10'), pay('2026-12-24')] });
records.acct = [{ id: 'chk', name: 'Chk', type: 'checking', open: 0 }];
records.exp = [spend('2026-12-12', 100), spend('2026-12-23', 20), spend('2026-12-24', 50), spend('2027-01-06', 7), spend('2027-01-07', 999)];
eq('the December check and January spending together', [viewedStats().net, viewedStats().spent, planningIncome()], [1600, 57, 1600]);
eq('usual is per budget', breakdown(records.exp, 'needs', currentPeriod())[0], { name: 'Groceries', amount: 57, usual: 120 });
records.cfg.push({ id: 'targets', needs: 1300, wants: 650, savings: 0, invest: 0, m_needs: 'amt', m_wants: 'amt', m_savings: 'amt', m_invest: 'amt' });
eq('dollars a month become dollars a budget', [periodTargets().needs, periodTargets().wants], [600, 300]);
const safe = safeToSpend();
eq('safe to spend: this check and its plan', [safe.until, safe.days, safe.plan], ['2027-01-06', 6, { planned: 900, spent: 57, bills: 0, left: 843 }]);
records.exp.push(spend('2026-12-30', 700));
eq('over plan for this budget', alerts().find((a) => a.kind === 'over'), { kind: 'over', bucket: 'needs', by: 157, later: false });
records.cfg = records.cfg.filter((c) => c.id !== 'period');
eq('by month, January has no check', [viewedStats().net, periodTargets().needs], [0, 1300]);
eq('days', [daysBetween('2026-12-24', '2027-01-06'), daysBetween('2027-03-10', '2027-03-20')], [13, 10]);
eq('months', span(monthPeriod('2027-02')), '2027-02-01 2027-02-28');

console.log(`${count - failed}/${count} budget period checks passed`);
process.exit(failed ? 1 : 0);
