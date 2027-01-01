// Unit tests for the weekly check-in: which week, everyday spending against the usual, bills that went up.
process.env.TZ = 'America/New_York';
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { lastWeek, reviewWeek } = await import('../src/model/week.ts');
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
const on = (today) => { clock.today = today; return lastWeek(); };
eq('mid-week', on('2026-12-23'), { from: '2026-12-13', to: '2026-12-19' });
eq('Sunday: the week that just ended', on('2026-12-20'), { from: '2026-12-13', to: '2026-12-19' });
eq('Saturday: not over yet', on('2026-12-19'), { from: '2026-12-06', to: '2026-12-12' });
eq('across the year', on('2027-01-03'), { from: '2026-12-27', to: '2027-01-02' });
eq('across a clock change', on('2026-11-04'), { from: '2026-10-25', to: '2026-10-31' });

clock.today = '2026-12-23';
const of = (more) => { Object.assign(records, { acct: [acct('chk', 'checking', 5000)], pay: [], exp: [], owed: [], cfg: [], rec: [], hold: [], mkt: [], goal: [], ...more }); return reviewWeek(lastWeek()); };
eq('an empty week', of({}), { everyday: 0, usual: null, bills: 0, saved: 0, top: [], higher: [], next: { count: 0, amount: 0, isGuess: false, unknown: 0 } });
const week = of({ exp: [exp('2026-12-12', 1), exp('2026-12-13', 30, { sub: 'Dining out' }), exp('2026-12-19', 20, { cat: 'needs', sub: 'Groceries' }), exp('2026-12-20', 1), exp('2026-12-15', 900, { cat: 'needs', rec: 'r' }), exp('2026-12-16', 100, { cat: 'savings', to: 's' }), exp('2026-12-17', 70, { cat: 'xfer', to: 'c' }), exp('2026-12-18', -5, { sub: 'Dining out' })] });
eq('first and last day count, bills and savings apart', [week.everyday, week.bills, week.saved], [45, 900, 100]);
eq('where it went', week.top, [{ name: 'Dining out', amount: 25 }, { name: 'Groceries', amount: 20 }]);
const weeks = (...amounts) => amounts.map((amt, i) => exp(['2026-12-06', '2026-11-29', '2026-11-22', '2026-11-15', '2026-11-08'][i], amt));
eq('one week before is too few', of({ exp: weeks(50) }).usual, null);
eq('usual: the average', of({ exp: weeks(50, 100) }).usual, 75);
eq('usual: four weeks at most', of({ exp: weeks(50, 100, 50, 100, 9000) }).usual, 75);
eq('usual: quiet weeks count', of({ exp: [...weeks(50), exp('2026-11-15', 50)] }).usual, 25);
eq('usual: rent does not', of({ exp: [...weeks(50, 100), exp('2026-12-07', 900, { cat: 'needs', rec: 'r' })] }).usual, 75);

const power = bill('Power', '2026-08-15', 80, {}, { vary: true, last: '2026-12-15' });
const paid = (date, amt) => exp(date, amt, { desc: 'Power', cat: 'needs', rec: 'Power' });
eq('higher than usual', of({ rec: [power], exp: [paid('2026-10-15', 90), paid('2026-11-15', 100), paid('2026-12-15', 140)] }).higher, [{ name: 'Power', amount: 140, usual: 95 }]);
eq('a little higher is not worth it', of({ rec: [power], exp: [paid('2026-11-15', 100), paid('2026-12-15', 115)] }).higher, []);
eq('nor a few dollars', of({ rec: [power], exp: [paid('2026-11-15', 10), paid('2026-12-15', 16)] }).higher, []);
eq('the first one has nothing before it', of({ rec: [power], exp: [paid('2026-12-15', 115)] }).higher, []);
eq('bills in the next week', of({ rec: [bill('Rent', '2026-12-30', 900), bill('Later', '2026-12-31', 5), { ...power, last: '2026-11-28', start: '2026-11-28', day: 28 }, pay('Job', '2026-12-24', 900)] }).next, { count: 2, amount: 980, isGuess: true, unknown: 0 });
eq('a refund on its way is not a bill', of({ exp: [exp('2026-12-26', -40)] }).next.count, 0);
eq('says which amounts are missing', of({ rec: [bill('Water', '2026-12-26', 0, {}, { vary: true }), bill('Rent', '2026-12-27', 900)] }).next, { count: 2, amount: 900, isGuess: false, unknown: 1 });

console.log(`${count - failed}/${count} week checks passed`);
process.exit(failed ? 1 : 0);
