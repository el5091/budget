// Unit tests for savings goals: what is saved toward each, how fast, and when it is reached.
process.env.TZ = 'America/New_York';
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { goalsOf, goalProgress, monthlyPace, moveFirst } = await import('../src/model/goals.ts');
const { readRecord } = await import('../src/model/validate.ts');
clock.today = '2026-12-24';
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const acct = (id, open, type = 'savings') => ({ id, name: id, type, open });
const move = (date, amt, to = 'sav', from = 'chk') => ({ id: date + amt, date, desc: 'm', amt, cat: 'savings', from, to });
const goal = (id, amt, rank, more = {}) => ({ id, name: id, amt, acct: 'sav', rank, ...more });
const set = (balance, exp, goals, keep) => Object.assign(records, { acct: [{ ...acct('sav', balance), ...(keep ? { keep } : {}) }, acct('chk', 0, 'checking')], exp, goal: goals });
const saved = () => records.goal.map((g) => goalProgress(g).saved);

// money fills goals in order
set(1500, [], [goal('b', 2000, 2), goal('a', 1000, 1)]);
eq('first in line first', [goalsOf('sav').map((g) => g.id), saved()], [['a', 'b'], [500, 1000]]);
set(1500, [], [goal('a', 1000, 1)], 800);
eq('money for something else is left out', saved(), [700]);
set(300, [], [goal('a', 1000, 1)], 800);
eq('never below zero', saved(), [0]);
set(-50, [], [goal('a', 1000, 1)]);
eq('overdrawn', saved(), [0]);
set(500, [move('2026-12-30', 400)], [goal('a', 1000, 1)]);
eq('a transfer dated ahead does not count yet', saved(), [500]);
set(500, [], [goal('a', 1000, 1, { acct: 'gone' })]);
eq('account was deleted', [goalProgress(records.goal[0]).saved, goalProgress(records.goal[0]).monthly], [0, null]);

// what is kept for other things belongs to the account, so goals never disturb each other
set(8200, [], [goal('a', 2000, 1), goal('b', 1000, 2)], 8200);
eq('both start from zero', saved(), [0, 0]);
records.goal.shift();
eq('deleting one leaves the other', saved(), [0]);
set(8200, [], [goal('a', 2000, 1)], 6200);
eq('full', saved(), [2000]);
records.goal[0].amt = 5000;
eq('a bigger goal counts nothing new', saved(), [2000]);
set(8200, [], [goal('a', 2000, 1)]);
eq('what another amount kept would count', goalProgress(goal('b', 9000, 2), 1200).saved, 5000);
set(900, [], [goal('a', 1000, 1)]);
records.acct[0].type = 'credit';
eq('an account that became a debt', [goalProgress(records.goal[0]).saved, goalProgress(records.goal[0]).hasAccount], [0, false]);
set(500, [], [goal('b', 1000, 1), goal('a', 300, 1)]);
eq('the same place in line: still one after the other', [goalsOf('sav').map((g) => g.id), saved()], [['a', 'b'], [200, 300]]);
set(570, [], [goal('a', 1000, 1)]);
eq('whole percent', goalProgress(records.goal[0]).percent, 57);
set(999.99, [], [goal('a', 1000, 1)]);
eq('not 100 until it is there', goalProgress(records.goal[0]).percent, 99);

// how fast
set(0, [move('2026-10-25', 300), move('2026-11-25', 300), move('2026-12-20', 300)], []);
eq('average month', Math.round(monthlyPace(records.acct[0])), 457);
set(0, [move('2026-01-01', 9000), move('2026-10-10', 300), move('2026-11-10', 300), move('2026-12-10', 300)], []);
eq('last 90 days only', Math.round(monthlyPace(records.acct[0])), 304);
set(0, [move('2026-12-04', 300)], []);
eq('a short history is not blown up', Math.round(monthlyPace(records.acct[0])), 300);
set(0, [move('2026-12-20', 300)], []);
eq('too early to tell', monthlyPace(records.acct[0]), null);
set(5000, [], []);
eq('never used', monthlyPace(records.acct[0]), null);
set(5000, [move('2026-11-10', 500, 'chk', 'sav')], []);
eq('shrinking', monthlyPace(records.acct[0]) < 0, true);

// when
const steady = [move('2026-10-10', 304.4), move('2026-11-10', 304.4), move('2026-12-10', 304.4), move('2026-01-01', 1)];
set(0, steady, [goal('a', 1000, 1), goal('b', 1000, 2)]);
const [first, second] = records.goal.map(goalProgress);
eq('date from the pace', [first.reachedOn.slice(0, 7), second.reachedOn.slice(0, 7)], ['2027-01', '2027-04']);
set(5000, steady, [goal('a', 1000, 1)]);
eq('reached', [goalProgress(records.goal[0]).isReached, goalProgress(records.goal[0]).reachedOn], [true, null]);
set(5000, [move('2026-11-10', 500, 'chk', 'sav')], [goal('a', 100000, 1)]);
eq('not growing: no date', goalProgress(records.goal[0]).reachedOn, null);
set(0, steady, [goal('a', 1e7, 1)]);
eq('centuries away: no date', goalProgress(records.goal[0]).reachedOn, null);
set(400, [], [goal('a', 1000, 1, { by: '2027-06-24' })]);
eq('needed a month to make the date', Math.round(goalProgress(records.goal[0]).needed), 100);
set(400, [], [goal('a', 1000, 1), goal('b', 1000, 2, { by: '2027-06-24' })]);
eq('those in front count too', Math.round(goalProgress(records.goal[1]).needed), 268);
set(400, [], [goal('a', 1000, 1, { by: '2026-12-01' })]);
eq('its date has passed', goalProgress(records.goal[0]).needed, null);

set(0, [], [goal('a', 1, 1), goal('b', 1, 2), goal('c', 1, 3)]);
eq('to the front', moveFirst(records.goal[2]).map((g) => g.id + g.rank), ['c1', 'a2', 'b3']);
eq('saved shape', readRecord('goal', { name: 'Trip', amt: '500', acct: 'sav', rank: 1, by: '' }), { name: 'Trip', amt: 500, acct: 'sav', rank: 1 });
eq('account keeps its number', readRecord('acct', { name: 'S', type: 'savings', open: 1, keep: 50 }).keep, 50);
eq('damaged', readRecord('goal', { name: 'Trip', amt: 'x' }), null);
console.log(`${count - failed}/${count} goal checks passed`);
process.exit(failed ? 1 : 0);
