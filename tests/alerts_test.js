// Unit tests for alerts: accounts about to run short and buckets about to run out.
process.env.TZ = 'America/New_York';
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { alerts } = await import('../src/model/alerts.ts');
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
const rule = (kind, id, start, t, more = {}) => ({ id, kind, freq: 'monthly', start, day: Number(start.slice(8)), active: true, ...more, t });
const bill = (id, start, amt, t = {}, more) => rule('exp', id, start, { desc: id, amt, cat: 'needs', from: 'chk', to: '', ...t }, more);
const pay = (id, start, net, t = {}, more) => rule('pay', id, start, { src: id, gross: net, tax: 0, net, to: 'chk', ...t }, { freq: 'biweekly', ...more });
const exp = (date, amt, more = {}) => ({ id: `${date}${amt}`, date, desc: 'x', amt, cat: 'wants', from: 'chk', to: '', ...more });
const flat = { id: 'targets', needs: 1500, wants: 500, savings: 0, invest: 0, m_needs: 'amt', m_wants: 'amt', m_savings: 'amt', m_invest: 'amt' };
const set = (more) => Object.assign(records, { acct: [acct('chk', 'checking', 5000)], pay: [], exp: [], owed: [], cfg: [flat], rec: [], hold: [], mkt: [], goal: [], ...more });
const of = (more) => { set(more); return alerts(); };
const check = (net, date = '2026-12-04', more = {}) => ({ id: date, date, src: 'Job', gross: net, tax: 0, net, to: 'chk', ...more });

eq('nothing to say', of({}), []);
eq('no plan yet', of({ cfg: [], exp: [exp('2026-12-05', 900)] }), []);

// accounts
eq('runs short', of({ acct: [acct('chk', 'checking', 100)], rec: [bill('Rent', '2026-12-20', 900)] }), [{ kind: 'short', account: 'chk', on: '2026-12-20', needs: 800 }]);
eq('not beyond two weeks', of({ acct: [acct('chk', 'checking', 100)], rec: [bill('Rent', '2026-12-25', 900)] }), []);

// over
eq('over plan', of({ exp: [exp('2026-12-05', 540)] }), [{ kind: 'over', bucket: 'wants', by: 40, later: false }]);
eq('exactly on plan is not over', of({ exp: [exp('2026-12-05', 1500, { cat: 'needs' })] }), []);
eq('bills will do it', of({ exp: [exp('2026-12-05', 1200, { cat: 'needs' })], rec: [bill('Rent', '2026-12-20', 400)] }), [{ kind: 'over', bucket: 'needs', by: 100, later: true }]);
eq('next month’s bills do not', of({ exp: [exp('2026-12-05', 1200, { cat: 'needs' })], rec: [bill('Rent', '2027-01-01', 400)] }), []);
eq('dated ahead is counted once', of({ exp: [exp('2026-12-05', 1000, { cat: 'needs' }), exp('2026-12-20', 400, { cat: 'needs' })] }), []);
eq('a refund makes room', of({ exp: [exp('2026-12-05', 540), exp('2026-12-06', -300)] }), []);

// nearly used up
eq('nearly used up', of({ exp: [exp('2026-12-05', 420)] }), [{ kind: 'near', bucket: 'wants', left: 80, days: 22 }]);
eq('a fifth left is fine', of({ exp: [exp('2026-12-05', 400)] }), []);
eq('all of it', of({ exp: [exp('2026-12-05', 500)] }), [{ kind: 'near', bucket: 'wants', left: 0, days: 22 }]);
clock.today = '2026-12-30';
eq('fine at the end of the month', of({ exp: [exp('2026-12-05', 480)] }), []);
clock.today = '2026-12-10';

// shares of the pay: what is still to come this month counts
const spent = { cfg: [], exp: [exp('2026-12-05', 400)] };
eq('over what came in', of({ ...spent, pay: [check(1000)] }), [{ kind: 'over', bucket: 'wants', by: 100, later: false }]);
eq('not with another paycheck on the way', of({ ...spent, pay: [check(1000)], rec: [pay('Job', '2026-12-18', 1000)] }), []);
eq('pay of an unknown size: nothing is said', of({ ...spent, pay: [check(1000)], rec: [pay('Job', '2026-12-18', 0, {}, { vary: true })] }), []);
eq('the paycheck’s own plan', of({ ...spent, pay: [check(1000)], rec: [pay('Job', '2026-12-18', 1000, { plan: { needs: 1000, wants: 0, savings: 0, invest: 0 } })] }), [{ kind: 'over', bucket: 'wants', by: 100, later: false }]);

eq('nor on payday, before it is entered', of({ ...spent, pay: [check(1000)], rec: [pay('Job', '2026-12-10', 1000, {}, { vary: true, freq: 'monthly' })] }), []);
eq('an account does not run short then either', of({ acct: [acct('chk', 'checking', 200)], rec: [bill('Rent', '2026-12-15', 900), pay('Job', '2026-12-10', 1000, {}, { vary: true })] }), []);
const own = { ...check(1000), plan: { needs: 900, wants: 100, savings: 0, invest: 0 } };
eq('dollar targets with pay of an unknown size', of({ exp: [exp('2026-12-05', 300)], pay: [own], rec: [pay('Job', '2026-12-18', 0, {}, { vary: true })] }), []);
eq('a plan without a usual amount is no plan', of({ ...spent, pay: [check(1000)], rec: [pay('Job', '2026-12-18', 0, { plan: { needs: 0, wants: 0, savings: 0, invest: 0 } }, { vary: true, last: '2026-12-04', start: '2026-12-04' })] }).length, 0);
eq('says when it rests on a guess', of({ acct: [acct('chk', 'checking', 100)], rec: [bill('Power', '2026-12-20', 150, {}, { vary: true })] }), [{ kind: 'short', account: 'chk', on: '2026-12-20', needs: 50, isGuess: true }]);

console.log(`${count - failed}/${count} alert checks passed`);
process.exit(failed ? 1 : 0);
