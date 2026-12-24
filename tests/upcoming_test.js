// Unit tests for upcoming bills: what is on the way, and how low each account gets.
process.env.TZ = 'America/New_York';
const { alreadyLogged, comingUp, outlookFor } = await import('../src/model/upcoming.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const TODAY = '2026-12-24';
const bill = (id, start, amt, more = {}, t = {}) => ({
  id, kind: 'exp', freq: 'monthly', start, day: Number(start.slice(8)), active: true, ...more,
  t: { desc: id, amt, cat: 'needs', from: 'chk', to: '', ...t },
});
const pay = (id, start, net, more = {}, t = {}) => ({
  id, kind: 'pay', freq: 'biweekly', start, day: Number(start.slice(8)), active: true, ...more,
  t: { src: id, gross: net, tax: 0, net, to: 'chk', ...t },
});
const list = (records, days = 14, today = TODAY) =>
  comingUp({ rec: [], pay: [], exp: [], ...records }, today, days);
const brief = (items) => items.map((c) => `${c.date.slice(5)} ${c.name} ${c.amount}`);

// which dates
eq('nothing', list({}), []);
eq('in date order', brief(list({ rec: [bill('Phone', '2027-01-05', 65), bill('Rent', '2026-11-01', 1350, { last: '2026-12-01' })] })), ['01-01 Rent 1350', '01-05 Phone 65']);
eq('last day counts', brief(list({ rec: [bill('A', '2027-01-07', 1)] })), ['01-07 A 1']);
eq('the day after does not', list({ rec: [bill('A', '2027-01-08', 1)] }), []);
eq('today is already logged', list({ rec: [bill('A', '2026-12-24', 1)] }), []);
eq('longer range', brief(list({ rec: [bill('A', '2027-01-08', 1)] }, 30)), ['01-08 A 1']);
eq('paused is left out', list({ rec: [bill('A', '2027-01-01', 1, { active: false })] }), []);
eq('every week comes twice', brief(list({ rec: [bill('Gym', '2026-12-28', 10, { freq: 'weekly' })] })), ['12-28 Gym 10', '01-04 Gym 10']);
eq('31st in a short month', brief(list({ rec: [bill('A', '2026-01-31', 1, { last: '2027-01-31' })] }, 14, '2027-02-20')), ['02-28 A 1']);
eq('behind on logging: only what is ahead', brief(list({ rec: [bill('A', '2026-10-26', 1)] })), ['12-26 A 1']);
eq('an expense dated ahead', brief(list({ exp: [{ id: 'x', date: '2026-12-30', desc: 'Dentist', amt: 80, cat: 'needs', from: 'chk', to: '' }, { id: 'y', date: TODAY, desc: 'Lunch', amt: 9, cat: 'wants', from: 'chk', to: '' }] })), ['12-30 Dentist 80']);
eq('a paycheck dated ahead', brief(list({ pay: [{ id: 'x', date: '2026-12-31', src: 'Bonus', gross: 500, tax: 0, net: 500, to: 'chk' }] })), ['12-31 Bonus 500']);
eq('payday before a holiday', brief(list({ rec: [pay('Job', '2027-01-01', 900, { adj: true })] })), ['12-31 Job 900']);
eq('payday moved to today is not ahead', list({ rec: [pay('Job', '2026-12-25', 900, { adj: true, freq: 'monthly' })] }), []);
eq('payday moved into the range', brief(list({ rec: [pay('Job', '2027-01-18', 900, { adj: true, freq: 'monthly' })] }, 22)), ['01-15 Job 900']);
eq('money in is listed before money out', brief(list({ rec: [bill('Rent', '2027-01-01', 5), pay('Job', '2027-01-01', 9)] })), ['01-01 Job 9', '01-01 Rent 5']);
eq('tapping opens the rule', list({ rec: [bill('Rent', '2027-01-01', 5)] })[0].ref, { collection: 'rec', id: 'Rent' });
eq('unnamed paycheck', brief(list({ rec: [pay('', '2027-01-01', 9)] })), ['01-01 Paycheck 9']);

// paychecks that vary
const vary = pay('Job', '2027-01-01', 1500, { vary: true });
const logged = (date, net, rec = 'Job') => ({ id: date, date, src: 'Job', gross: net, tax: 0, net, to: 'chk', rec });
const only = (records) => { const [c] = list(records); return [c.amount, c.estimated]; };
eq('varies: the typical amount', only({ rec: [vary] }), [1500, true]);
eq('varies: lowest of the last three', only({ rec: [vary], pay: [logged('2026-10-01', 100), logged('2026-11-01', 1900), logged('2026-11-15', 1700), logged('2026-12-01', 2100)] }), [1700, true]);
eq('varies: only its own paychecks', only({ rec: [vary], pay: [logged('2026-12-01', 5, 'Other')] }), [1500, true]);
eq('varies: no amount known', only({ rec: [pay('Job', '2027-01-01', 0, { vary: true })] }), [null, true]);
eq('fixed is not an estimate', only({ rec: [pay('Job', '2027-01-01', 900)] }), [900, false]);

// bills that vary
const power = bill('Power', '2027-01-01', 80, { vary: true });
const paid = (date, amt, rec = 'Power') => ({ id: date, date, desc: 'Power', amt, cat: 'needs', from: 'chk', to: '', rec });
eq('bill varies: the typical amount', only({ rec: [power] }), [80, true]);
eq('bill varies: highest of the last three', only({ rec: [power], exp: [paid('2026-09-01', 300), paid('2026-10-01', 90), paid('2026-11-01', 120), paid('2026-12-01', 95)] }), [120, true]);
eq('bill varies: only its own', only({ rec: [power], exp: [paid('2026-12-01', 500, 'Water')] }), [80, true]);
eq('bill varies: nothing known', only({ rec: [bill('Power', '2027-01-01', 0, { vary: true })] }), [null, true]);
const late = bill('Power', '2026-11-20', 80, { vary: true });
eq('unanswered bills count as leaving today', list({ rec: [late] }).map((c) => [c.date, c.due]), [[TODAY, '2026-11-20'], [TODAY, '2026-12-20']]);
eq('answered ones do not', list({ rec: [{ ...late, last: '2026-12-20' }] }), []);
const by = (date, amt, more = {}) => ({ ...paid(date, amt), id: `x${date}${amt}`, rec: undefined, ...more });
const waits = (exp) => list({ rec: [{ ...late, last: '2026-11-30' }], exp }).map((c) => c.due);
eq('waits', waits([]), ['2026-12-20']);
eq('not once it was logged by hand', waits([by('2026-12-18', 70)]), []);
eq('ten days either way', [waits([by('2026-12-10', 70)]), waits([by('2026-12-09', 70)])], [[], ['2026-12-20']]);
eq('a refund does not settle it', waits([by('2026-12-18', -70)]), ['2026-12-20']);
eq('nor another shop', waits([by('2026-12-18', 70, { desc: 'Bakery' })]), ['2026-12-20']);
eq('one expense settles one bill', list({ rec: [{ ...late, freq: 'weekly', start: '2026-12-14', last: undefined }], exp: [by('2026-12-18', 70)] }).flatMap((c) => c.due ?? []), ['2026-12-21']);
eq('answered on another device', waits([by('2026-12-20', 70, { id: 'rPower_20261220', rec: 'Power' })]), []);
eq('the nearest by date', alreadyLogged(late, '2026-12-20', [by('2026-12-19', 7), by('2026-12-12', 8)]).amt, 7);
eq('a paycheck waiting for its amount', list({ rec: [pay('Job', '2026-12-23', 900, { vary: true })] }).map((c) => [c.date, c.due]), [[TODAY, '2026-12-23'], ['2027-01-06', undefined]]);
eq('paused ones do not', list({ rec: [{ ...late, active: false }] }), []);

// how low an account gets
const look = (records, balance, id = 'chk', days = 14) => outlookFor(list(records, days), id, balance);
eq('nothing goes out', look({ rec: [pay('Job', '2027-01-01', 9)] }, 100), null);
eq('enough', look({ rec: [bill('Rent', '2027-01-01', 60)] }, 100), { lowest: 40, lowestOn: '2027-01-01', shortOn: null, needsPay: false });
eq('down to zero is enough', look({ rec: [bill('Rent', '2027-01-01', 100)] }, 100).shortOn, null);
eq('cents do not drift', look({ rec: [bill('A', '2027-01-01', 0.1), bill('B', '2027-01-02', 0.2)] }, 0.3), { lowest: 0, lowestOn: '2027-01-02', shortOn: null, needsPay: false });
eq('short', look({ rec: [bill('Rent', '2027-01-01', 160), bill('Phone', '2027-01-03', 20)] }, 100), { lowest: -80, lowestOn: '2027-01-03', shortOn: '2027-01-01', needsPay: false });
eq('pay the same day covers it', look({ rec: [bill('Rent', '2027-01-01', 160), pay('Job', '2027-01-01', 200)] }, 100), { lowest: 140, lowestOn: '2027-01-01', shortOn: null, needsPay: false });
eq('pay the day after is too late', look({ rec: [bill('Rent', '2027-01-01', 160), pay('Job', '2027-01-02', 200)] }, 100).shortOn, '2027-01-01');
eq('a guessed bill still counts', look({ rec: [power] }, 100), { lowest: 20, lowestOn: '2027-01-01', shortOn: null, needsPay: false });
eq('an unknown bill moves nothing', look({ rec: [bill('Power', '2027-01-01', 0, { vary: true })] }, 100), null);
eq('relies on pay that varies', look({ rec: [bill('Rent', '2027-01-01', 160), vary] }, 100), { lowest: 1440, lowestOn: '2027-01-01', shortOn: null, needsPay: true });
eq('does not rely on it', look({ rec: [bill('Rent', '2027-01-01', 60), vary] }, 100).needsPay, false);
eq('unknown pay counts as nothing', look({ rec: [bill('Rent', '2027-01-01', 160), pay('Job', '2027-01-01', 0, { vary: true })] }, 100).lowest, -60);
const split = pay('Job', '2027-01-01', 1000, {}, { split: [{ to: 'sav', pct: 25 }] });
eq('split pay goes to both', ['chk', 'sav'].map((id) => list({ rec: [split] })[0].moves[id]), [750, 250]);
eq('a transfer leaves one and reaches the other', list({ rec: [bill('Move', '2027-01-01', 50, {}, { cat: 'xfer', to: 'sav' })] })[0].moves, { chk: -50, sav: 50 });
eq('a transfer to itself changes nothing', look({ rec: [bill('Move', '2027-01-01', 50, {}, { to: 'chk' })] }, 10), null);
eq('no account: listed, moves nothing', list({ rec: [bill('A', '2027-01-01', 5, {}, { from: '' })] })[0].moves, {});
eq('another account is not touched', look({ rec: [bill('A', '2027-01-01', 5, {}, { from: 'card' })] }, 1), null);
console.log(`${count - failed}/${count} upcoming checks passed`);
process.exit(failed ? 1 : 0);
