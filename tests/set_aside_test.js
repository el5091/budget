// Setting aside for bills: equal parts before each is due, exactly what it cost together, and never counted twice.
import { addDays } from '../src/lib/dates.ts';
import { alerts } from '../src/model/alerts.ts';
import { balanceOf, monthStats, periodStats } from '../src/model/balances.ts';
import { currentPeriod, periodAfter, periodOf } from '../src/model/period.ts';
import { safeToSpend } from '../src/model/safeToSpend.ts';
import { previousDate } from '../src/model/schedule.ts';
import { bigBills, heldFor, viewedBreakdown } from '../src/model/setAside.ts';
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
const job = (freq, start) => ({ id: 'job', kind: 'pay', freq, start, day: Number(start.slice(8)), active: true, last: start, t: { src: 'Work', gross: 2000, tax: 400, net: 1600, to: 'chk' } });
const bill = (id, desc, amt, freq, start, more = {}) => ({ id, kind: 'exp', freq, start, day: Number(start.slice(8)), active: true, spread: true, t: { desc, amt, cat: 'needs', sub: 'Housing', from: 'chk', to: '' }, ...more });
const paid = (rule, due, amt = rule.t.amt, date = due) => ({ ...rule.t, id: `r${rule.id}_${due.replaceAll('-', '')}`, date, amt, rec: rule.id });
const check = (date) => ({ id: `p${date}`, date, src: 'Work', gross: 2000, tax: 400, net: 1600, to: 'chk' });
const needs = (day) => periodStats(periodOf(day)).byBucket.needs;
function set({ pay = job('biweekly', '2026-12-24'), bills, exp = [], today = '2027-01-08', by = 'pay', checks = ['2026-12-24', '2027-01-07'] }) {
  clock.today = clock.viewed = today;
  records.acct = [{ id: 'chk', name: 'Chk', type: 'checking', open: 1000 }, { id: 'sav', name: 'Sav', type: 'savings', open: 0 }];
  records.rec = [pay, ...bills];
  records.pay = checks.map(check);
  records.exp = exp;
  records.owed = [];
  records.cfg = [{ id: 'period', by }];
}

eq('the time before', [['monthly', 31, '2027-02-28'], ['monthly', 31, '2027-03-31'], ['monthly', 1, '2027-01-01'], ['semi', 1, '2027-01-15'], ['semi', 1, '2027-01-01'], ['weekly', 5, '2027-01-05'], ['biweekly', 5, '2027-01-05']].map(([freq, day, date]) => previousDate({ freq, day }, date)), ['2027-01-31', '2027-02-28', '2026-12-01', '2027-01-01', '2026-12-15', '2026-12-29', '2026-12-22']);

const rent = bill('rent', 'Rent', 1350, 'monthly', '2027-01-01', { last: '2027-01-01' });
set({ bills: [rent], exp: [paid(rent, '2027-01-01')] });
eq('half from each check before it', [needs('2026-12-10'), needs('2026-12-24'), needs('2027-01-07'), needs('2027-01-21')], [675, 675, 675, 675]);
eq('balances and months stay', [balanceOf(records.acct[0]), monthStats('2027-01').byBucket.needs, monthStats('2026-12').byBucket.needs], [1000 + 3200 - 1350, 1350, 0]);
eq('in its category', viewedBreakdown('needs').map((s) => [s.name, s.amount]), [['Housing', 675]]);
eq('held', [heldFor('rent', '2027-02-01'), heldFor('rent', '2027-03-01'), heldFor('x', '2027-02-01')], [675, 0, 0]);
eq('listed', bigBills().map(({ rule, ...b }) => [rule.id, b]), [['rent', { isOn: true, due: '2027-02-01', amount: 1350, parts: 2, held: 675 }]]);
let safe = safeToSpend();
eq('safe to spend keeps it', [safe.money.aside, safe.money.left, safe.plan], [675, 2850 - 675 - safe.money.later, { planned: 1280, spent: 675, bills: 0, left: 605 }]);
eq('no warning', alerts().filter((a) => a.kind === 'over'), []);
records.rec[1] = { ...rent, spread: false };
eq('off: where it is paid', [needs('2026-12-10'), needs('2026-12-24'), needs('2027-01-07'), needs('2027-01-21')], [0, 1350, 0, 0]);
eq('off: nothing held', [safeToSpend().money.aside, bigBills()[0].isOn], [0, false]);
set({ bills: [rent], exp: [paid(rent, '2027-01-01')], by: 'month' });
eq('by month nothing changes', [needs('2027-01-10'), bigBills(), safeToSpend().money.aside], [1350, [], 0]);

// due before payday: as a bill, not as set aside
set({ bills: [bill('rent', 'Rent', 1350, 'monthly', '2027-01-15')] });
safe = safeToSpend();
eq('due soon', [safe.money.bills, safe.money.aside, safe.plan.bills, safe.plan.spent], [1350, 0, 0, 675]);
set({ bills: [bill('rent', 'Rent', 1350, 'monthly', '2027-01-21')] });
eq('on a payday: that check helps too', [needs('2026-12-24'), needs('2027-01-07'), needs('2027-01-21')], [450, 450, 450]);

// odd cents, moved dates, other amounts
const odd = bill('odd', 'Odd', 100.01, 'monthly', '2027-01-30', { last: '2027-01-30' });
set({ bills: [odd], exp: [paid(odd, '2027-01-30', 100.01, '2027-02-02')], today: '2027-02-03' });
eq('to the cent, by the day it was due', [needs('2027-01-07'), needs('2027-01-21'), Math.round((needs('2027-01-07') + needs('2027-01-21')) * 100)], [50, 50.01, 10001]);
eq('the next one starts after it', [needs('2027-02-04'), needs('2027-02-18')], [50, 50.01]);

// whatever the rhythm, together they are what was paid
for (const [name, pay] of Object.entries({ weekly: job('weekly', '2026-12-04'), biweekly: job('biweekly', '2026-12-04'), semi: job('semi', '2026-12-01'), monthly: job('monthly', '2026-12-25') })) {
  for (const freq of ['weekly', 'biweekly', 'semi', 'monthly']) {
    const rule = bill('b', 'Bill', 333.33, freq, '2026-07-01', { last: '2026-12-31' });
    const exp = [];
    for (let due = freq === 'monthly' || freq === 'semi' ? '2026-12-01' : '2026-12-30'; due >= '2026-08-01'; due = previousDate(rule, due)) exp.push(paid(rule, due));
    set({ pay, bills: [{ ...rule, active: false }], exp, today: '2027-01-08', checks: [] });
    let sum = 0;
    for (let p = periodOf('2026-06-01'); p.from < '2027-02-01'; p = periodAfter(p)) sum += Math.round(periodStats(p).byBucket.needs * 100);
    eq(`paid ${name}, bill ${freq}`, sum, exp.length * 33333);
  }
}

// bills that vary
const power = bill('pow', 'Power', 0, 'monthly', '2026-12-20', { vary: true, last: '2026-12-20' });
set({ bills: [power], exp: [paid(power, '2026-12-20', 90)] });
eq('a guess from the last', [bigBills()[0].amount, needs('2026-12-24'), needs('2027-01-07')], [90, 45, 45]);
clock.today = clock.viewed = '2027-01-22';
records.exp.push({ id: 'hand', date: '2027-01-21', desc: 'Power', amt: 80, cat: 'needs', from: 'chk', to: '' });
const before = needs('2027-01-07');
eq('logged by hand while it waits: once', [before, needs('2027-01-21') >= 80], [0, true]);

set({ bills: [{ ...rent, t: { ...rent.t, from: 'sav' } }] });
eq('paid from savings: nothing kept in checking', safeToSpend().money.aside, 0);
set({ bills: [bill('w', 'Class', 20, 'weekly', '2027-01-04')] });
eq('more often than pay: not big', bigBills(), []);
eq('the day budgets start', addDays(currentPeriod().from, 14), '2027-01-21');

console.log(`${count - failed}/${count} set-aside checks passed`);
process.exit(failed ? 1 : 0);
