// Unit tests for safe to spend: until when, what is taken off, and which of the two limits wins.
process.env.TZ = 'America/New_York';
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { wholePlan } = await import('../src/model/payAhead.ts');
const { currentPeriod, viewedPeriod } = await import('../src/model/period.ts');
const { viewedStats } = await import('../src/model/balances.ts');
const { safeToSpend } = await import('../src/model/safeToSpend.ts');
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
const set = (more) => Object.assign(records, { acct: [acct('chk', 'checking', 2000)], pay: [], exp: [], owed: [], cfg: [], rec: [], hold: [], mkt: [], goal: [], ...more });
const job = pay('Job', '2026-12-18', 1000);
const of = (more) => { set(more); return safeToSpend(); };
const at = (more) => of(more).money;

// until when
eq('nothing to spend from', of({ acct: [acct('s', 'savings', 900)] }), null);
eq('no payday known: the month', [of({}).payday, of({}).until, of({}).days], [null, '2026-12-31', 22]);
eq('until the day before payday', (({ payday, until, days }) => [payday, until, days])(of({ rec: [job] })), ['2026-12-18', '2026-12-17', 8]);
eq('payday tomorrow', of({ rec: [pay('Job', '2026-12-11', 9)] }).days, 1);
eq('pay into savings is not a payday', of({ acct: [acct('chk', 'checking', 1), acct('sav', 'savings', 1)], rec: [pay('Side', '2026-12-12', 50, { to: 'sav' }), job] }).payday, '2026-12-18');
eq('varying pay is still a payday', of({ rec: [pay('Job', '2026-12-18', 0, {}, { vary: true })] }).payday, '2026-12-18');

// money at hand
eq('checking and cash, not savings', at({ acct: [acct('chk', 'checking', 2000), acct('c', 'cash', 50), acct('s', 'savings', 9000), acct('i', 'invest', 9000), acct('o', 'other', 7)] }).have, 2050);
eq('bills before payday only', at({ rec: [job, bill('Phone', '2026-12-15', 60), bill('Rent', '2026-12-18', 900), bill('Gym', '2026-12-28', 30)] }), { have: 2000, bills: 60, cards: 0, goals: 0, aside: 0, later: 0, left: 1940 });
eq('a planned move to savings counts', at({ acct: [acct('chk', 'checking', 2000), acct('sav', 'savings', 0)], rec: [job, bill('Save', '2026-12-12', 200, { cat: 'savings', to: 'sav' })] }).left, 1800);
eq('between checking and cash does not', at({ acct: [acct('chk', 'checking', 2000), acct('c', 'cash', 0)], rec: [job, bill('ATM', '2026-12-12', 200, { cat: 'xfer', to: 'c' })] }).left, 2000);
eq('a bill without an account does', at({ rec: [job, bill('Phone', '2026-12-15', 60, { from: '' })] }).bills, 60);
eq('a bill paid from savings does not', at({ acct: [acct('chk', 'checking', 2000), acct('sav', 'savings', 500)], rec: [job, bill('Tax', '2026-12-15', 60, { from: 'sav' })] }).bills, 0);
const withCard = (owed, rec = []) => at({ acct: [acct('chk', 'checking', 2000), acct('visa', 'credit', owed)], rec: [job, ...rec] });
const cardPayment = (amt) => bill('Pay card', '2026-12-14', amt, { cat: 'xfer', to: 'visa' });
eq('all of the card', withCard(300), { have: 2000, bills: 0, cards: 300, goals: 0, aside: 0, later: 0, left: 1700 });
eq('its planned payment is not counted twice', withCard(300, [cardPayment(300)]).left, 1700);
eq('a payment for more than is owed', withCard(300, [cardPayment(350)]).left, 1650);
eq('a card in credit adds nothing', withCard(-40).left, 2000);
eq('a bill charged to the card', withCard(300, [bill('Netflix', '2026-12-13', 15, { from: 'visa' })]).left, 1685);
eq('a loan is not due at once, its payment is', at({ acct: [acct('chk', 'checking', 2000), acct('car', 'loan', 9000)], rec: [job, bill('Car', '2026-12-14', 250, { cat: 'needs', to: 'car' })] }), { have: 2000, bills: 250, cards: 0, goals: 0, aside: 0, later: 0, left: 1750 });
eq('goals kept in checking are savings', at({ goal: [{ id: 'g', name: 'Trip', amt: 500, acct: 'chk', rank: 1 }] }).left, 1500);
eq('entries dated ahead count once', at({ exp: [exp('2026-12-12', 80, { cat: 'needs' })], rec: [job] }).left, 1920);

// small pay on the side, and pay that does not cover what comes after it
const side = pay('Tutoring', '2026-12-11', 50, {}, { freq: 'weekly' });
eq('a small paycheck is not payday', (({ amount, payday }) => [amount, payday])(of({ rec: [side, pay('Job', '2026-12-18', 2000), bill('Rent', '2026-12-14', 1800)] })), [200, '2026-12-18']);
eq('rent bigger than the check before it', (({ later, left }) => [later, left])(at({ acct: [acct('chk', 'checking', 800)], rec: [pay('Job', '2026-12-31', 1400, {}, { freq: 'monthly' }), bill('Rent', '2027-01-01', 1500)] })), [100, 700]);
eq('nothing kept when pay covers it', at({ rec: [job, bill('Rent', '2026-12-19', 900)] }).later, 0);
eq('money that is short later is not below zero now', (({ later, left }) => [later, left])(at({ acct: [acct('chk', 'checking', 100)], rec: [pay('Job', '2026-12-18', 100, {}, { freq: 'monthly' }), bill('Rent', '2026-12-19', 900)] })), [100, 0]);
eq('unknown pay: nothing is said past it', at({ rec: [pay('Job', '2026-12-18', 0, {}, { vary: true }), bill('Rent', '2026-12-19', 9000)] }).later, 0);

// bills that vary
eq('a bill waiting for its amount is held back', at({ rec: [job, bill('Power', '2026-12-08', 120, {}, { vary: true })] }).bills, 120);
eq('last month’s is not in this month’s plan', of({ cfg: [flat], rec: [job, bill('Power', '2026-11-28', 120, {}, { vary: true, last: undefined })] }).plan.bills, 120);
eq('a guessed card payment is not more than what is owed', at({ acct: [acct('chk', 'checking', 2000), acct('visa', 'credit', 100)], rec: [job, bill('Pay Visa', '2026-12-15', 400, { cat: 'xfer', to: 'visa' }, { vary: true })] }).cards, 100);

eq('nor one already logged by hand', (({ have, bills }) => [have, bills])(at({ rec: [job, bill('Power', '2026-12-08', 120, {}, { vary: true })], exp: [exp('2026-12-07', 118, { desc: 'Power', cat: 'needs' })] })), [1882, 0]);
eq('pay waiting for its amount is not the next payday', of({ rec: [pay('Job', '2026-12-10', 900, {}, { vary: true })] }).payday, '2026-12-24');

// the plan
const check = (net, date = '2026-12-04') => ({ id: date, date, src: 'Job', gross: net, tax: 0, net, to: '' });
eq('no paycheck yet, shares only', of({}).plan, null);
eq('shares of the pay so far', of({ pay: [check(1000)], exp: [exp('2026-12-05', 100), exp('2026-12-05', 70, { cat: 'savings' })], rec: [job] }).plan, { planned: 800, spent: 100, bills: 0, left: 700 });
eq('shares: bills only until payday', of({ pay: [check(1000)], rec: [job, bill('Phone', '2026-12-15', 60), bill('Gym', '2026-12-28', 30)] }).plan.bills, 60);
eq('dollars: bills for the whole month', of({ cfg: [flat], rec: [job, bill('Phone', '2026-12-15', 60), bill('Gym', '2026-12-28', 30), bill('Rent', '2027-01-01', 900)] }).plan, { planned: 2000, spent: 0, bills: 90, left: 1910 });
eq('next month’s bills are next month’s plan', of({ pay: [check(1000)], rec: [pay('Job', '2027-01-08', 1000), bill('Rent', '2027-01-01', 900)] }).plan.bills, 0);
eq('an expense dated ahead is spent, not coming', of({ cfg: [flat], exp: [exp('2026-12-20', 80)] }).plan, { planned: 2000, spent: 80, bills: 0, left: 1920 });
eq('pay logged ahead is not here yet', of({ pay: [check(1000), check(1000, '2026-12-18')] }).plan.planned, 800);
eq('a refund gives room', of({ cfg: [flat], exp: [exp('2026-12-05', 100), exp('2026-12-06', -40)] }).plan.left, 1940);

// pay still to come: rent first, the second check on its way
const fair = { acct: [acct('chk', 'checking', 9000)], pay: [check(2000, '2026-12-04')] };
const second = pay('Job', '2026-12-18', 2000, {}, { start: '2026-12-04', day: 4, last: '2026-12-04' });
// 80% of 4000 is 3200; less rent 1700 and 130 is 1370, for 22 days of which 8 are before payday: 498.18
eq('the whole month, spread until payday', of({ ...fair, exp: [exp('2026-12-01', 1700, { cat: 'needs' }), exp('2026-12-05', 130)], rec: [second] }).plan, { planned: 3200, spent: 1830, bills: 0, left: 498.18, share: { rest: 1370, days: 8, ofDays: 22 } });
// a bill after payday comes off first: 1370 - 270 = 1100, and 8 of 22 days of it is 400
eq('less the bills of the whole month', of({ ...fair, exp: [exp('2026-12-01', 1830, { cat: 'needs' })], rec: [second, bill('Gym', '2026-12-28', 270)] }).plan.left, 400);
eq('really over, by what the whole month lacks', of({ ...fair, exp: [exp('2026-12-01', 3300)], rec: [second] }).plan.left, -100);
eq('this check still has more: as before', of({ ...fair, exp: [exp('2026-12-01', 100)], rec: [second] }).plan, { planned: 1600, spent: 100, bills: 0, left: 1500 });
eq('a check of an unknown size is not counted', of({ ...fair, exp: [exp('2026-12-01', 1830)], rec: [pay('Job', '2026-12-18', 0, {}, { vary: true })] }).plan.left, -230);
eq('the money at hand still decides', of({ ...fair, acct: [acct('chk', 'checking', 2000)], exp: [exp('2026-12-01', 1830)], rec: [second] }).amount, 170);
const whole = () => wholePlan(currentPeriod(), viewedStats());
of({ ...fair, rec: [second] });
eq('the plan of all pay', [whole().net, whole().total.needs, whole().ahead.map((p) => p.date), whole().isKnown], [4000, 2000, ['2026-12-18'], true]);
of({ ...fair, rec: [pay('Job', '2026-12-18', 0, {}, { vary: true })] });
eq('unknown: only what is there', [whole().net, whole().ahead.length, whole().isKnown], [2000, 0, false]);
clock.viewed = '2026-11-15';
of({ ...fair, rec: [second] });
eq('a month that is over gets nothing', wholePlan(viewedPeriod(), viewedStats()).net, 0);
clock.viewed = '2026-12-01';

// the lower one
eq('the plan is lower', of({ pay: [check(1000)], rec: [job] }).amount, 800);
eq('the money is lower', of({ acct: [acct('chk', 'checking', 300)], pay: [check(1000)], rec: [job] }).amount, 300);
eq('never below zero', [of({ acct: [acct('chk', 'checking', 10)], rec: [job, bill('Phone', '2026-12-15', 60)] }).amount, safeToSpend().money.left], [0, -50]);
eq('cents stay cents', at({ acct: [acct('chk', 'checking', 0.3)], rec: [job, bill('a', '2026-12-15', 0.1), bill('b', '2026-12-16', 0.1)] }).left, 0.1);
console.log(`${count - failed}/${count} safe to spend checks passed`);
process.exit(failed ? 1 : 0);
