// Unit tests for money in that is not pay: what it raises, and what it leaves alone.
process.env.TZ = 'America/New_York';
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { balanceOf, monthStats, netWorth, planningIncome } = await import('../src/model/balances.ts');
const { safeToSpend } = await import('../src/model/safeToSpend.ts');
const { alerts } = await import('../src/model/alerts.ts');
const { comingUp } = await import('../src/model/upcoming.ts');
const { moneyIn, startsPlanned } = await import('../src/model/moneyIn.ts');
const { readRecord, toStored } = await import('../src/model/validate.ts');
clock.today = '2026-12-10';
clock.viewed = '2026-12-01';
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const acct = (id, type, open) => ({ id, name: id, type, open });
const job = (date, net) => ({ id: `job${date}`, date, src: 'Job', gross: net * 1.25, tax: net * 0.25, net, to: 'chk' });
const extra = (date, amount, to, planned) => ({ id: `x${date}${amount}`, date, ...moneyIn('Dividend', amount, to, planned) });
const rule = (id, start, t, more = {}) => ({ id, kind: 'pay', freq: 'weekly', start, day: Number(start.slice(8)), active: true, ...more, t });
const targets = (needs, wants) => ({ id: 'targets', needs, wants, savings: 0, invest: 0 });
const set = (more) =>
  Object.assign(records, { acct: [acct('chk', 'checking', 1000), acct('sav', 'savings', 500)], pay: [], exp: [], owed: [], cfg: [], rec: [], hold: [], mkt: [], goal: [], ...more });

// balances and the month
set({ pay: [job('2026-12-04', 800), extra('2026-12-05', 12.5, 'sav', false)] });
eq('raises its account', balanceOf(records.acct[1]), 512.5);
eq('raises net worth', netWorth(), 2312.5);
eq('kept: take-home and gross stay', [monthStats('2026-12').net, monthStats('2026-12').gross], [800, 1000]);
eq('kept: spending stays', monthStats('2026-12').spent, 0);
eq('kept: still listed', monthStats('2026-12').extras.length, 1);
set({ pay: [job('2026-12-04', 800), extra('2026-12-05', 100, 'chk', true)] });
eq('planned: joins take-home, untaxed', [monthStats('2026-12').net, monthStats('2026-12').gross, monthStats('2026-12').tax], [900, 1100, 200]);
eq('starts out of the plan in savings', [startsPlanned(records.acct[1]), startsPlanned(records.acct[0]), startsPlanned(undefined)], [false, true, true]);

// income to plan with
set({ pay: [job('2026-11-20', 800), extra('2026-12-05', 40, 'chk', true)] });
eq('a gift is not the month’s income', planningIncome(), 800);
set({ pay: [job('2026-11-20', 800), job('2026-12-04', 700), extra('2026-12-05', 40, 'chk', true)] });
eq('but adds to it', planningIncome(), 740);

// coming up
const weekly = rule('div', '2026-12-11', moneyIn('Dividend', 5, 'sav', false));
set({ rec: [weekly] });
eq('comes up as money in', comingUp(records, clock.today, 14).map((c) => [c.date, c.name, c.kind, c.extra, c.moves]), [
  ['2026-12-11', 'Dividend', 'pay', 'kept', { sav: 5 }],
  ['2026-12-18', 'Dividend', 'pay', 'kept', { sav: 5 }],
]);
eq('without a name', comingUp({ ...records, rec: [rule('n', '2026-12-11', moneyIn('', 5, 'sav', false))] }, clock.today, 5)[0].name, 'Money in');

// safe to spend: never payday, whatever its size
const pay = rule('Job', '2026-12-18', { src: 'Job', gross: 500, tax: 0, net: 500, to: 'chk' }, { freq: 'biweekly' });
set({ rec: [pay, rule('gift', '2026-12-12', moneyIn('Gift', 900, 'chk', true), { freq: 'monthly' })] });
eq('a big gift is not payday', safeToSpend().payday, '2026-12-18');
set({ rec: [pay, rule('div', '2026-12-12', moneyIn('Dividend', 0, 'chk', false), { vary: true })] });
eq('nor is interest of an unknown size', safeToSpend().payday, '2026-12-18');
set({ rec: [rule('div', '2026-12-12', moneyIn('Dividend', 5, 'chk', true))] });
eq('alone it gives no payday', safeToSpend().payday, null);
set({ cfg: [targets(50, 30)], pay: [extra('2026-12-05', 10, 'chk', true)] });
eq('a gift alone is no plan to go by', safeToSpend().plan, null);

// alerts: ten dollars of interest is not a month's budget
const spent = { id: 'e', date: '2026-12-06', desc: 'Food', amt: 100, cat: 'needs', from: 'chk', to: '' };
set({ cfg: [targets(50, 30)], pay: [extra('2026-12-05', 10, 'chk', true)], exp: [spent] });
eq('no false overspending before payday', alerts(), []);
set({ cfg: [targets(50, 30)], pay: [job('2026-12-04', 800)], rec: [rule('div', '2026-12-12', moneyIn('Dividend', 0, 'chk', true), { vary: true })], exp: [{ ...spent, amt: 500 }] });
eq('unknown interest does not hide a warning', alerts().map((a) => a.kind), ['over']);

// saved and read back
const saved = extra('2026-12-05', 10, 'sav', false);
const { id: _id, ...fields } = saved;
eq('survives storage', readRecord('pay', toStored(saved)), { ...fields });
eq('a paycheck stays a paycheck', 'extra' in readRecord('pay', { ...toStored(saved), extra: 'other' }), false);
eq('a rule keeps it too', readRecord('rec', toStored(weekly)).t.extra, 'kept');

console.log(`${count - failed}/${count} money in checks passed`);
process.exit(failed ? 1 : 0);
